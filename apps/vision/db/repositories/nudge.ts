// 今日のひとつを出すアプリ（nudge_app）と出さない時間（nudge_setting）を読み書きする（設定 E・出すアプリ F・はじめての O1）。
// 書くのはアプリだけ。ネイティブのモジュールへの受け渡し（setConfig）は #398 で足す
import { DEFAULT_MODE, MODES, NUDGE_SETTING_ID, NudgeApp, NudgeMode, nudgeAppId } from '@/lib/nudge';
import { serializeWrites } from '../serial';
import type { Db, Deps } from '../types';

type AppRow = { id: string; package_name: string; label: string; mode: string; sort_order: number | null; deleted_at: string | null };

export function nudgeRepository(db: Db, deps: Deps) {
  const upsert = async (packageName: string, label: string, mode: NudgeMode, now: string) => {
    const id = nudgeAppId(packageName);
    const cur = await db.getFirstAsync<AppRow>('SELECT id, package_name, label, mode, sort_order, deleted_at FROM nudge_apps WHERE id = ?', [id]);
    if (!cur) {
      const max = await db.getFirstAsync<{ m: number | null }>('SELECT MAX(sort_order) AS m FROM nudge_apps WHERE deleted_at IS NULL', []);
      await db.runAsync(
        'INSERT INTO nudge_apps (id, package_name, label, mode, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [id, packageName, label, mode, (max?.m ?? -1) + 1, now, now]);
      return;
    }
    if (cur.mode === mode && cur.deleted_at == null && cur.label === label) return;
    await db.runAsync('UPDATE nudge_apps SET label = ?, mode = ?, deleted_at = NULL, updated_at = ? WHERE id = ?', [label, mode, now, id]);
  };

  const repo = {
    async listApps(): Promise<NudgeApp[]> {
      const rows = await db.getAllAsync<AppRow>(
        'SELECT id, package_name, label, mode, sort_order, deleted_at FROM nudge_apps WHERE deleted_at IS NULL ORDER BY sort_order, label', []);
      return rows.map((r) => ({
        id: r.id, packageName: r.package_name, label: r.label,
        mode: (MODES.includes(r.mode as NudgeMode) ? r.mode : 'off') as NudgeMode, sortOrder: r.sort_order ?? 0,
      }));
    },

    /** 1つのアプリの出し方を決める（なければ足す） */
    async setApp(packageName: string, label: string, mode: NudgeMode): Promise<void> {
      await upsert(packageName, label, mode, deps.now().toISOString());
    },

    /**
     * はじめて（O1）：選んだアプリを出す（新しいアプリと、出さないにしていたアプリは DEFAULT_MODE。もう出しているアプリの出し方は変えない）、
     * 選ばなかった候補で、もう登録しているものは出さないにする
     */
    async chooseApps(choices: { packageName: string; label: string; on: boolean }[]): Promise<void> {
      const now = deps.now().toISOString();
      await db.withTransactionAsync(async () => {
        for (const c of choices) {
          const exists = await db.getFirstAsync<{ id: string; mode: string }>('SELECT id, mode FROM nudge_apps WHERE id = ? AND deleted_at IS NULL', [nudgeAppId(c.packageName)]);
          const keep = exists && exists.mode !== 'off' && MODES.includes(exists.mode as NudgeMode) ? (exists.mode as NudgeMode) : null;
          if (c.on) await upsert(c.packageName, c.label, keep ?? DEFAULT_MODE, now);
          else if (exists) await upsert(c.packageName, c.label, 'off', now);
        }
      });
    },

    /** 設定（E）の「出し方」：出しているアプリ全部の出し方をそろえる（出さないにしたアプリはそのまま） */
    async setModeForAll(mode: Exclude<NudgeMode, 'off'>): Promise<void> {
      await db.runAsync("UPDATE nudge_apps SET mode = ?, updated_at = ? WHERE deleted_at IS NULL AND mode != 'off' AND mode != ?",
        [mode, deps.now().toISOString(), mode]);
    },

    /** 出さない時間（始まりと終わりの両方か、両方 null） */
    async getQuiet(): Promise<{ start: string | null; end: string | null }> {
      const r = await db.getFirstAsync<{ quiet_start: string | null; quiet_end: string | null }>(
        'SELECT quiet_start, quiet_end FROM nudge_settings WHERE id = ? AND deleted_at IS NULL', [NUDGE_SETTING_ID]);
      return { start: r?.quiet_start ?? null, end: r?.quiet_end ?? null };
    },

    async setQuiet(start: string | null, end: string | null): Promise<void> {
      const s = start && end ? start : null;
      const e = start && end ? end : null;
      const now = deps.now().toISOString();
      const cur = await db.getFirstAsync<{ id: string; deleted_at: string | null }>('SELECT id, deleted_at FROM nudge_settings WHERE id = ?', [NUDGE_SETTING_ID]);
      if (!cur) {
        await db.runAsync('INSERT INTO nudge_settings (id, quiet_start, quiet_end, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', [NUDGE_SETTING_ID, s, e, now, now]);
      } else {
        await db.runAsync('UPDATE nudge_settings SET quiet_start = ?, quiet_end = ?, deleted_at = NULL, updated_at = ? WHERE id = ?', [s, e, now, NUDGE_SETTING_ID]);
      }
    },
  };
  return serializeWrites(db, repo, ['setApp', 'chooseApps', 'setModeForAll', 'setQuiet']);
}

export type NudgeRepository = ReturnType<typeof nudgeRepository>;
