import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, PermissionsAndroid, Platform, Pressable, Switch, TextInput, View } from 'react-native';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { ChatAppSheet, CONNECTOR_NOTE } from '@/components/claude/ChatAppSheet';
import { Icon } from '@/components/Icon';
import { Row } from '@/components/Row';
import { Screen, SectionTitle, T } from '@/components/Text';
import { TopBar } from '@/components/TopBar';
import type { AccountSwitch } from '@/db/repositories/sync';
import { DiagnosticsSheet } from '@/features/nudge/DiagnosticsSheet';
import { PermissionSheet } from '@/features/onboarding/PermissionSheet';
import { useAuth } from '@/hooks/auth';
import { useChatApp } from '@/hooks/chatApp';
import { useData, useRepos } from '@/hooks/data';
import { SIGN_IN_MESSAGES, useSignIn } from '@/hooks/signIn';
import { useSync } from '@/hooks/sync';
import { mcpServerUrl } from '@/lib/auth/config';
import { CHAT_APP_NAMES } from '@/lib/chat';
import type { SyncErrorCode } from '@/lib/sync/engine';
import { appsSummary, parseHm, quietSummary } from '@/lib/nudge';
import { NudgeDiagnostics, NudgeStatus, VisionNudge } from '@/lib/nudgeBridge';
import { diagnosticsSummary, tryMessage } from '@/lib/nudgeDiagnostics';
import { formatCount, lifeWeeksLeft } from '@/lib/timeClose';
import { colors, radius, space, type } from '@/theme';

const syncErrorMessage = (code: SyncErrorCode) => ({
  accountChanged: '前に同期したのと違うアカウントでログインしたので、同期を止めています。',
  signedOut: 'ログインの期限が切れました。もう一度ログインしてください。',
  forbidden: 'サーバーに断られました（権限が足りません）。ログアウトして、ログインし直してください。',
  throttled: 'サーバーが混んでいます。少し待ってから、自動でやり直します。',
  network: 'サーバーにつながりませんでした。つながるようになったら、自動でやり直します。',
  rejected: 'サーバーに断られました。',
  server: 'サーバーで問題が起きました。少し待ってから、自動でやり直します。',
}[code]);

const pad = (n: number) => String(n).padStart(2, '0');
const formatSyncedAt = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/**
 * 設定（Figma v6 の E）：今日のひとつ（出すアプリ・出さない時間・そろっていないときの許可）、アカウントと同期、コネクタ、詳しく。
 * 出し方はアプリごとに出すアプリ（F）で選ぶ（設定では選ばない。二重にしない）。状態・試す・同期の中身は「詳しく」の中。保存したものは hooks/nudgePush.ts がネイティブに写す。
 * 許可の行は、ネイティブのモジュールの getStatus を開いたとき・前面に戻ったときに読む（モジュールがない web・E2E では出さない）
 */
export default function SettingsScreen() {
  const repos = useRepos();
  const { data: nudge } = useData(async (r) => ({ apps: await r.nudge.listApps(), quiet: await r.nudge.getQuiet() }));
  const { data: timeSettings } = useData(async (r) => {
    const t = await r.local.timeSettings();
    return { ...t, lifeWeeks: t.life.on ? lifeWeeksLeft(t.life.birth, t.life.age, Date.now()) : null };
  });
  const lifeWeeks = timeSettings?.lifeWeeks ?? null;
  const [sheet, setSheet] = useState<'quiet' | 'permission' | 'diagnostics' | null>(null);
  const [details, setDetails] = useState(false);
  const auth = useAuth();
  const sync = useSync();
  const { signIn, busy: signingIn, error: signInError } = useSignIn();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const signedIn = auth.status === 'signedIn';
  const nudgeStatus = useNudgeStatus(sheet === null);
  const { diagnostics, refresh: refreshDiagnostics } = useNudgeDiagnostics(sheet === null);
  const [trying, setTrying] = useState(false);
  const [tryNotice, setTryNotice] = useState<string | null>(null);
  const [notifyNotice, setNotifyNotice] = useState<string | null>(null);
  const chatApp = useChatApp();
  const [chatAppSheet, setChatAppSheet] = useState(false);

  const toggleNotify = async (kind: 'morning' | 'monday', on: boolean) => {
    const current = timeSettings?.notify ?? { morning: true, monday: false };
    const next = kind === 'morning' ? { ...current, morning: on } : { ...current, monday: on };
    if (kind === 'morning') await repos.local.setNotifyMorning(on);
    else await repos.local.setNotifyMonday(on);
    void VisionNudge?.setNotificationPrefs?.(next.morning, next.monday).catch(() => {});
    if (on) {
      const granted = await requestNotificationPermission();
      setNotifyNotice(granted ? null : '通知が許可されていないため届きません。端末の設定から許可できます');
    } else {
      setNotifyNotice(null);
    }
  };

  const tryNow = async () => {
    setTrying(true);
    setTryNotice(null);
    try {
      const result = VisionNudge?.showNow ? await VisionNudge.showNow() : null;
      setTryNotice(tryMessage(result));
    } catch {
      setTryNotice('出せませんでした。もう一度押してください。');
    } finally {
      setTrying(false);
      refreshDiagnostics();
    }
  };

  const signOut = async () => {
    setBusy(true);
    try {
      const { revoked } = await auth.signOut();
      setNotice(revoked ? 'ログアウトしました。' : 'ログアウトしました（サーバーへの取り消しは届きませんでした）。');
    } finally {
      setBusy(false);
    }
  };

  const switchAccount = async (mode: AccountSwitch) => {
    setBusy(true);
    try {
      await sync.switchAccount(mode);
    } catch {
      setNotice('切り替えられませんでした。通信を確かめて、もう一度選んでください。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen testID="settings-screen">
      <TopBar title="設定" onBack={() => router.back()} />

      <SectionTitle title="今日のひとつ" />
      <Row title="出すアプリ" value={nudge ? appsSummary(nudge.apps) : ''} onPress={() => router.push('/nudge-apps')} testID="open-nudge-apps" valueTestID="nudge-apps-value" />
      <Row title="出さない時間" value={nudge ? quietSummary(nudge.quiet.start, nudge.quiet.end) : ''} onPress={() => setSheet('quiet')} testID="open-quiet" valueTestID="quiet-value" />
      {/* 許可は、そろっていないとき（と読めないとき）だけ出す。そろったら「詳しく」の中 */}
      {!(nudgeStatus?.accessibility && nudgeStatus.overlay) && (
        <Row title="今日のひとつを出すための許可" value={permissionSummary(nudgeStatus)} onPress={() => setSheet('permission')}
          testID="open-permission" valueTestID="permission-value" />
      )}
      {nudgeStatus?.accessibility && nudgeStatus.serviceRunning === false && (
        <View style={{ gap: space.s, marginTop: space.m }} testID="nudge-stopped">
          <T variant="note">今日のひとつが止まっています（電池の節約などで止められることがあります）</T>
          <Button label="もう一度オンにする" variant="secondary" onPress={() => { void VisionNudge?.openSettings?.('accessibility').catch(() => {}); }}
            testID="nudge-restart" />
        </View>
      )}
      {/* 時間と閉じる（Figma v8 の E。#36） */}
      <SectionTitle title="時間と閉じる" />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.l, minHeight: 64, borderBottomWidth: 1, borderBottomColor: colors.line }}>
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="body">使った時間を出す</T>
          <T variant="note" color={colors.sub}>今日そのアプリで使った時間と、今日の残り</T>
        </View>
        <Switch accessibilityLabel="使った時間を出す" value={timeSettings?.showUsed ?? true} onValueChange={(on) => { void repos.local.setShowUsed(on); }}
          trackColor={{ false: colors.line, true: colors.ink }} thumbColor={colors.surface} ios_backgroundColor={colors.line} testID="show-used-toggle" />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.l, minHeight: 64, borderBottomWidth: 1, borderBottomColor: colors.line }}>
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="body">開かなかった日を朝に知らせる</T>
          <T variant="note" color={colors.sub}>きのう開かなかった登録アプリがあった朝だけ、音なしで</T>
        </View>
        <Switch accessibilityLabel="開かなかった日を朝に知らせる" value={timeSettings?.notify.morning ?? true}
          onValueChange={(on) => { void toggleNotify('morning', on); }}
          trackColor={{ false: colors.line, true: colors.ink }} thumbColor={colors.surface} ios_backgroundColor={colors.line} testID="notify-morning-toggle" />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.l, minHeight: 64, borderBottomWidth: 1, borderBottomColor: colors.line }}>
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="body">月曜に先週のまとめ</T>
          <T variant="note" color={colors.sub}>先週の平均と閉じた回数を月曜の朝に</T>
        </View>
        <Switch accessibilityLabel="月曜に先週のまとめ" value={timeSettings?.notify.monday ?? false}
          onValueChange={(on) => { void toggleNotify('monday', on); }}
          trackColor={{ false: colors.line, true: colors.ink }} thumbColor={colors.surface} ios_backgroundColor={colors.line} testID="notify-monday-toggle" />
      </View>
      {notifyNotice && <T variant="note" color={colors.sub} style={{ marginTop: space.s }} testID="notify-permission-note">{notifyNotice}</T>}
      <Row title="人生の残りを週で出す" value={lifeWeeks != null ? `約 ${formatCount(lifeWeeks)}週` : 'オフ'} onPress={() => router.push('/life-weeks')}
        testID="open-life-weeks" valueTestID="life-weeks-value" />
      <Row title="週のふりかえり" sub="使った時間・閉じた回数・開かなかった日" onPress={() => router.push('/week')} testID="open-week" />
      <T variant="note" color={colors.sub} style={{ marginTop: space.m }}>時間・回数は端末の中だけ。同期しません</T>

      <SectionTitle title="アカウントと同期" />
      <Row title="ログイン" value={signedIn ? 'ログインしています' : 'ログインしていません'} valueTestID="account-status" />
      {!signedIn && (
        <View style={{ gap: space.m, marginTop: space.l }}>
          {signInError && <T variant="body" accessibilityRole="alert" testID="signin-error">{SIGN_IN_MESSAGES[signInError]}</T>}
          {auth.expired && <T variant="body">ログインの期限が切れました。もう一度ログインしてください。</T>}
          <Button label={signInError ? 'もう一度ログイン' : 'パスキーでログイン'} onPress={signIn} busy={signingIn} testID="signin" />
          <T variant="note" color={colors.sub}>KARADA・ことばと同じアカウントです。ログインしなくても、この端末だけで使えます</T>
        </View>
      )}
      {signedIn && (
        <>
          <Row title="最後に同期した時刻" value={sync.lastSyncedAt ? formatSyncedAt(sync.lastSyncedAt) : 'まだ'} valueTestID="sync-last" />
          {!sync.configured && <T variant="note" color={colors.sub} style={{ marginTop: space.m }} testID="sync-unconfigured">同期の先（ひのめのサーバー）がまだありません。書いたものはこの端末に残り、できたら送ります。</T>}
          {sync.error && <T variant="note" style={{ marginTop: space.m }} testID="sync-error">{syncErrorMessage(sync.error)}</T>}
          {sync.configured && <Button label={sync.syncing ? '同期しています' : '今すぐ同期'} variant="secondary" onPress={sync.syncNow} disabled={sync.syncing} style={{ marginTop: space.l }} testID="sync-now" />}
          {sync.error === 'accountChanged' && (
            <View style={{ gap: space.s, marginTop: space.l }}>
              <T variant="bodyM">前と違うアカウントでログインしました</T>
              <T variant="note" color={colors.sub}>この端末の場面は、前に同期したアカウントのものです。どうするかを選ぶまで、同期を止めています。</T>
              <Button label="この端末の場面を新しいアカウントに送る" variant="secondary" onPress={() => switchAccount('send')} disabled={busy} />
              <Button label="端末の場面を消して、新しいアカウントから受け取り直す" variant="secondary" onPress={() => switchAccount('replace')} disabled={busy} />
            </View>
          )}
          <Button label="ログアウト" variant="text" onPress={signOut} disabled={busy} style={{ marginTop: space.xl }} testID="signout" />
          <T variant="note" color={colors.sub} style={{ textAlign: 'center' }}>ログアウトしても、この端末の場面は消えません</T>
        </>
      )}

      <T variant="note" color={colors.sub} style={{ marginTop: space.m }}>写真はこの端末にだけ保存します</T>

      <SectionTitle title="AI と話す" />
      <Row title="使う AI" value={CHAT_APP_NAMES[chatApp]} onPress={() => setChatAppSheet(true)} testID="open-chat-app" valueTestID="chat-app-value" />
      <T variant="note" color={colors.sub} style={{ marginTop: space.m }} testID="connector-note">{CONNECTOR_NOTE[chatApp]}</T>
      <T variant="body" selectable style={{ marginTop: space.s }} testID="connector-url">{mcpServerUrl}</T>


      {/* ふだん要らないもの（状態・試す・同期の中身）は「詳しく」の中（Figma v6 の E） */}
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: details }} onPress={() => setDetails((v) => !v)}
        style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', minHeight: 56, marginTop: space.xl, gap: space.s }, pressed && { opacity: 0.6 }]}
        testID="settings-details">
        <T variant="body" style={{ flex: 1 }}>詳しく</T>
        <View style={{ transform: [{ rotate: details ? '-90deg' : '90deg' }] }}><Icon name="chevronRight" size={20} color={colors.sub} /></View>
      </Pressable>
      {details && (
        <View testID="settings-details-body">
          {nudgeStatus?.accessibility && nudgeStatus.overlay && (
            <Row title="今日のひとつを出すための許可" value={permissionSummary(nudgeStatus)} onPress={() => setSheet('permission')}
              testID="open-permission" valueTestID="permission-value" />
          )}
          {VisionNudge?.getDiagnostics && (
            <Row title="今日のひとつの状態" value={diagnosticsSummary(diagnostics)} onPress={() => setSheet('diagnostics')}
              testID="open-nudge-diagnostics" valueTestID="nudge-diagnostics-value" />
          )}
          {VisionNudge?.showNow && (
            <View style={{ gap: space.s, marginTop: space.m }}>
              <Button label="今日のひとつを試す" variant="secondary" onPress={tryNow} busy={trying} testID="nudge-try" />
              {tryNotice && <T variant="note" accessibilityRole="alert" testID="nudge-try-notice">{tryNotice}</T>}
            </View>
          )}

          {signedIn && (
            <>
              <Row title="送っていない変更" value={`${sync.pending}件`} valueTestID="sync-pending" />
              {sync.rejected > 0 && <Row title="断られた変更" value={`${sync.rejected}件`} valueTestID="sync-rejected" />}
            </>
          )}
        </View>
      )}

      {notice && <T variant="note" accessibilityRole="alert" style={{ marginTop: space.xl }} testID="settings-notice">{notice}</T>}

      {sheet === 'quiet' && nudge && (
        <QuietSheet start={nudge.quiet.start} end={nudge.quiet.end} onClose={() => setSheet(null)}
          onSave={async (s, e) => { await repos.nudge.setQuiet(s, e); setSheet(null); }} />
      )}
      <ChatAppSheet visible={chatAppSheet} current={chatApp} onClose={() => setChatAppSheet(false)}
        onChoose={async (a) => { await repos.local.setChatApp(a); setChatAppSheet(false); }} />
      <PermissionSheet visible={sheet === 'permission'} onClose={() => setSheet(null)} />
      <DiagnosticsSheet visible={sheet === 'diagnostics'} onClose={() => setSheet(null)} onChanged={refreshDiagnostics} />
    </Screen>
  );
}

/** 許可の状態（getStatus）。active のあいだ、開いたとき・前面に戻ったときに読み直す。モジュールがなければ null */
function useNudgeStatus(active: boolean) {
  const [status, setStatus] = useState<NudgeStatus | null>(null);
  const refresh = useCallback(() => {
    VisionNudge?.getStatus?.().then(setStatus).catch(() => setStatus(null));
  }, []);
  useEffect(() => {
    if (!active) return;
    refresh();
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') refresh(); });
    return () => sub.remove();
  }, [active, refresh]);
  return status;
}

/** 今日のひとつの状態（getDiagnostics）。読み直し方は useNudgeStatus と同じ。モジュールがなければ null */
function useNudgeDiagnostics(active: boolean) {
  const [diagnostics, setDiagnostics] = useState<NudgeDiagnostics | null>(null);
  const refresh = useCallback(() => {
    VisionNudge?.getDiagnostics?.().then(setDiagnostics).catch(() => setDiagnostics(null));
  }, []);
  useEffect(() => {
    if (!active) return;
    refresh();
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') refresh(); });
    return () => sub.remove();
  }, [active, refresh]);
  return { diagnostics, refresh };
}

/** 許可の行の値。読めないとき（モジュールがない）は出さない */
function permissionSummary(s: NudgeStatus | null): string {
  if (!s) return '';
  return s.accessibility && s.overlay ? 'そろっています' : 'まだ';
}

/** Android 13 以降の通知の許可（POST_NOTIFICATIONS）を聞く。Android 12 以下や web ではそのまま true */
async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) return true;
  try {
    const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    return res === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

/** 出さない時間（始まりと終わり。日をまたいでよい） */
function QuietSheet({ start, end, onClose, onSave }: {
  start: string | null; end: string | null; onClose: () => void; onSave: (start: string | null, end: string | null) => void;
}) {
  const [s, setS] = useState(start ?? '23:00');
  const [e, setE] = useState(end ?? '07:00');
  const [error, setError] = useState<string | null>(null);
  const save = () => {
    const a = parseHm(s);
    const b = parseHm(e);
    if (!a || !b) { setError('時刻は 23:00 のように入れてください'); return; }
    if (a === b) { setError('始まりと終わりを別の時刻にしてください'); return; }
    onSave(a, b);
  };
  const input = { ...type.body, color: colors.ink, borderWidth: 1, borderColor: colors.border, borderRadius: radius.button, minHeight: 48, paddingHorizontal: space.m, flex: 1 };
  return (
    <BottomSheet visible title="出さない時間" onClose={onClose} testID="quiet-sheet">
      <T variant="note" color={colors.sub}>この時間は今日のひとつを出しません（日をまたいでよい）</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m, marginTop: space.l }}>
        <TextInput accessibilityLabel="始まり" value={s} onChangeText={setS} style={input} keyboardType="numbers-and-punctuation" testID="quiet-start" />
        <T variant="body">–</T>
        <TextInput accessibilityLabel="終わり" value={e} onChangeText={setE} style={input} keyboardType="numbers-and-punctuation" testID="quiet-end" />
      </View>
      {error && <T variant="note" accessibilityRole="alert" style={{ marginTop: space.s }}>{error}</T>}
      <Button label="保存" onPress={save} style={{ marginTop: space.l }} testID="quiet-save" />
      <Button label="出さない時間をなしにする" variant="text" onPress={() => onSave(null, null)} style={{ alignSelf: 'flex-start' }} testID="quiet-clear" />
    </BottomSheet>
  );
}
