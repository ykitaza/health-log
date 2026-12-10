import { decisionLabel, diagnosticsRows, diagnosticsSummary, tryMessage } from '../nudgeDiagnostics';
import type { NudgeDiagnostics } from '../nudgeBridge';

const base: NudgeDiagnostics = {
  configSaved: true, appCount: 3, activeAppCount: 2, candidateCount: 1, accessibility: true, serviceRunning: true, overlay: true,
  today: '2026-12-01', shownToday: [], lastDecision: null,
};

describe('nudgeDiagnostics', () => {
  it('行の値は、いちばん先に直すことを1つ出す', () => {
    expect(diagnosticsSummary(null)).toBe('');
    expect(diagnosticsSummary({ ...base, serviceRunning: false })).toBe('つながっていません');
    expect(diagnosticsSummary({ ...base, configSaved: false, appCount: 0, activeAppCount: 0 })).toBe('出すアプリが届いていません');
    expect(diagnosticsSummary({ ...base, candidateCount: 0 })).toBe('場面が届いていません');
    expect(diagnosticsSummary(base)).toBe('まだ判定していません');
    expect(diagnosticsSummary({
      ...base,
      lastDecision: { reason: 'ALREADY_SHOWN_TODAY', launch: null, packageName: 'com.google.android.youtube', label: 'YouTube', candidateCount: 1, at: 0 },
    })).toBe('今日はもうこのアプリで出した');
  });

  it('出そうとして出せなかったときは、その理由を足す', () => {
    const d = { reason: 'SHOW_FIRST_OF_DAY', launch: 'START_FAILED' as const, packageName: 'com.twitter.android', label: 'X', candidateCount: 1, at: 0 };
    expect(decisionLabel(d)).toBe('X：出す（1日の最初の1回）（画面を出せませんでした）');
    expect(decisionLabel({ ...d, launch: 'SHOWN' })).toBe('X：出す（1日の最初の1回）');
    expect(decisionLabel({ ...d, reason: 'SHOW_EVERY_TIME', launch: 'SHOWN' })).toBe('X：出す（開くたびに）');
    expect(decisionLabel({ ...d, reason: 'SHOW_ON_OPEN', launch: 'SHOWN' })).toBe('X：出す（開いたとき）');
    expect(decisionLabel({ ...d, reason: 'SHOW_EVERY_WATCH', launch: 'SHOWN' })).toBe('X：出す（20分ごと）');
  });

  it('詳細の行：アプリ数・場面数・今日出したアプリ・写した結果', () => {
    const rows = diagnosticsRows({ ...base, shownToday: [{ packageName: 'com.google.android.youtube', label: 'YouTube' }] },
      { at: '2026-12-01T12:00:00.000Z', error: 'setCandidates: 形が正しくありません' });
    const value = (title: string) => rows.find((r) => r.title === title)?.value;
    expect(value('設定のアプリ')).toBe('2件（出さないを含めて3件）');
    expect(value('候補の場面')).toBe('1件');
    expect(value('今日すでに出したアプリ')).toBe('YouTube');
    expect(value('最後の判定')).toBe('まだありません');
    expect(value('最後に写した結果')).toBe('失敗：setCandidates: 形が正しくありません');
    expect(diagnosticsRows({ ...base, configSaved: false }, null).find((r) => r.title === '設定のアプリ')?.value).toBe('まだ届いていません');
  });

  it('試して出せなかったら理由を出す。出せたら何も出さない', () => {
    expect(tryMessage({ shown: true, reason: 'SHOWN' })).toBeNull();
    expect(tryMessage({ shown: false, reason: 'NO_CANDIDATES' })).toMatch('出す場面がありません');
    expect(tryMessage({ shown: false, reason: 'START_FAILED' })).toMatch('他のアプリの上に表示');
    expect(tryMessage(null)).toMatch('まだ使えません');
  });
});
