import type { EntityState, PushChange } from '@/lib/api';
import { backfillOutbox, insertSeeds } from '../migrations';
import { oneAtATime } from '../serial';
import { SQL_DELETE_HC_TOKENS } from './healthConnect';
import { LOOK_KEY, mirrorLook, parseLook } from '@/theme/appearance';
import { isLook } from '@/theme/look';
import { APPEARANCE_SETTING_ID, SQL_DELETE_PROFILE } from './settings';
import { ENTITIES, EntitySpec, SPEC_BY_TYPE, SyncType, toApiFields, toDbFields } from '../syncSpec';
import type { Db } from '../types';

export type OutboxRow = {
  seq: number;
  change_id: string;
  entity_type: string;
  entity_id: string;
  parent_id: string | null;
  op: PushChange['op'];
  fields: string | null;
  changed_at: string;
  /** 手入力（'app'）か、Health Connect の取り込み（'import'）。版4で足した */
  origin: 'app' | 'import';
};

/** outbox の1行を、送る形にする（真偽値を true/false に。delete・restore には fields を付けない。origin は積んだときのまま） */
export function toPushChange(row: OutboxRow): PushChange {
  const spec = SPEC_BY_TYPE.get(row.entity_type as SyncType);
  const base: PushChange = {
    change_id: row.change_id, entity_type: row.entity_type, entity_id: row.entity_id,
    ...(row.parent_id != null ? { parent_id: row.parent_id } : {}),
    op: row.op, changed_at: row.changed_at, origin: row.origin,
  };
  if (row.op === 'delete' || row.op === 'restore' || !row.fields || !spec) return base;
  return { ...base, fields: toApiFields(spec, JSON.parse(row.fields)) };
}

type Applied = 'applied' | 'held' | 'skipped';

/**
 * 前と違うアカウントでログインしたときの選び方（docs/sync-design.md の「アカウントが変わったとき」）
 * - send：この端末の記録を、新しいアカウントに送る（今の記録をすべて outbox に積み直す）
 * - replace：端末の記録を消し、新しいアカウントから受け取り直す（入れたばかりの端末と同じにする）
 */
export type AccountSwitch = 'send' | 'replace';

/** 同期した相手のアカウント（アクセストークンの sub）を置く sync_meta のキー。画面やログには出さない */
const ACCOUNT_KEY = 'account';

/**
 * sync_seen・sync_held で対象を指すキー。品目（親の中でだけ一意）は「親の ID/品目の ID」にする
 * （MCP の複製は、別の食事で同じ品目の ID を使うため）
 */
const keyOf = (state: Pick<EntityState, 'entity_id' | 'parent_id'>) =>
  state.parent_id ? `${state.parent_id}/${state.entity_id}` : state.entity_id;

/**
 * 同期の保存先（outbox、受け取りの位置、受け取った状態の当てはめ）。
 * 当てはめは、記録の書き込みと同じ列（serial.ts の oneAtATime）に並べ、トランザクションの中で行う。
 * そのあいだは sync_meta に applying を置き、トリガーが outbox に積まないようにする
 */
export function syncStore(db: Db) {
  const meta = async (key: string) =>
    (await db.getFirstAsync<{ value: string | null }>('SELECT value FROM sync_meta WHERE key = ?', [key]))?.value ?? null;
  const putMeta = (key: string, value: string | null) => db.runAsync(
    'INSERT INTO sync_meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [key, value],
  );

  const hold = (state: EntityState) => db.runAsync(
    `INSERT INTO sync_held (entity_type, entity_id, seq, state) VALUES (?, ?, ?, ?)
     ON CONFLICT (entity_type, entity_id) DO UPDATE SET seq = excluded.seq, state = excluded.state WHERE excluded.seq > sync_held.seq`,
    [state.entity_type, keyOf(state), state.seq, JSON.stringify(state)],
  );

  const exists = async (table: string, id: string) =>
    (await db.getFirstAsync<{ id: string }>(`SELECT id FROM ${table} WHERE id = ?`, [id])) != null;

  /**
   * 1つの状態を当てはめる。端末でまだ送っていない変更（pending）がある項目と削除は、端末の値を残す
   * （上書きのあとに、その変更をもう一度当てはめたのと同じ。その変更は次の送信でサーバーに届く）
   */
  async function applyOne(spec: EntitySpec, state: EntityState): Promise<Applied> {
    const seen = await db.getFirstAsync<{ seq: number }>(
      'SELECT seq FROM sync_seen WHERE entity_type = ? AND entity_id = ?', [state.entity_type, keyOf(state)],
    );
    if (seen && seen.seq >= state.seq) return forget(state, seen.seq);
    const pending = await db.getAllAsync<{ op: string; fields: string | null }>(
      `SELECT op, fields FROM sync_outbox WHERE status = 'pending' AND entity_type = ? AND entity_id = ?${spec.parent ? ' AND parent_id IS ?' : ''} ORDER BY seq`,
      [state.entity_type, state.entity_id, ...(spec.parent ? [state.parent_id] : [])],
    );
    const localFields = new Set(pending.flatMap((p) => (p.fields ? Object.keys(JSON.parse(p.fields)) : [])));
    const localDeletion = pending.some((p) => p.op === 'delete' || p.op === 'restore');
    const values = toDbFields(spec, state.fields);
    for (const k of localFields) delete values[k];
    // 品目は (親の列, id) で指す。親（食事）が端末にないうちは当てはめない
    const where = spec.parent ? `${spec.parent.column} = ? AND id = ?` : 'id = ?';
    const whereArgs = spec.parent ? [state.parent_id, state.entity_id] : [state.entity_id];
    if (spec.parent && (typeof state.parent_id !== 'string' || !(await exists(spec.parent.table, state.parent_id)))) {
      return hold(state).then(() => 'held');
    }
    const row = await db.getFirstAsync<{ id: string }>(`SELECT id FROM ${spec.table} WHERE ${where}`, whereArgs);
    if (!row && spec.required.some((k) => values[k] == null)) {
      // 端末にない記録が消えているなら、作らない（戻されたら、そのときの状態に項目がそろって届く）
      if (state.deleted) return markSeen(state).then(() => forget(state, state.seq));
      return hold(state).then(() => 'held');
    }
    for (const [k, table] of Object.entries(spec.refs ?? {})) {
      const ref = values[k];
      if (typeof ref === 'string' && !(await exists(table, ref))) return hold(state).then(() => 'held');
    }
    const deletedAt = state.deleted ? state.deleted_at ?? state.updated_at : null;
    const cols = Object.keys(values);
    if (row) {
      const sets = [...cols.map((c) => `${c} = ?`), 'updated_at = MAX(updated_at, ?)', ...(localDeletion ? [] : ['deleted_at = ?'])];
      await db.runAsync(`UPDATE ${spec.table} SET ${sets.join(', ')} WHERE ${where}`,
        [...cols.map((c) => values[c]), state.updated_at, ...(localDeletion ? [] : [deletedAt]), ...whereArgs]);
    } else {
      const parentCol = spec.parent ? [spec.parent.column] : [];
      const all = ['id', ...parentCol, ...cols, 'created_at', 'updated_at', 'deleted_at'];
      await db.runAsync(`INSERT INTO ${spec.table} (${all.join(', ')}) VALUES (${all.map(() => '?').join(', ')})`,
        [state.entity_id, ...(spec.parent ? [state.parent_id] : []), ...cols.map((c) => values[c]), state.created_at, state.updated_at, deletedAt]);
    }
    await markSeen(state);
    await forget(state, state.seq);
    return 'applied';
  }

  const markSeen = (state: EntityState) => db.runAsync(
    `INSERT INTO sync_seen (entity_type, entity_id, seq) VALUES (?, ?, ?)
     ON CONFLICT (entity_type, entity_id) DO UPDATE SET seq = excluded.seq`, [state.entity_type, keyOf(state), state.seq],
  );

  /** 取っておいた状態のうち、seq 以下のもの（もう当てはめた・要らない）を消す */
  const forget = async (state: EntityState, seq: number): Promise<Applied> => {
    await db.runAsync('DELETE FROM sync_held WHERE entity_type = ? AND entity_id = ? AND seq <= ?', [state.entity_type, keyOf(state), seq]);
    return 'skipped';
  };

  /**
   * 同期で届いた見た目（settings の appearance_look）を、起動が読む端末の写し（sync_meta・web は localStorage）に書く。
   * 起動の読み出しは同期のままで、いまの表示は変えない（開き直したときに変わる。違いは設定の画面が知らせる）。
   * 知らない値・消えた行は写さない。端末でまだ送っていない変更があれば、行はその値のままなので写しも変わらない
   */
  async function mirrorPulledLook(): Promise<void> {
    try {
      const row = await db.getFirstAsync<{ value: string | null }>(
        'SELECT value FROM settings WHERE id = ? AND deleted_at IS NULL', [APPEARANCE_SETTING_ID],
      );
      if (!isLook(row?.value)) return;
      const look = parseLook(row.value);
      if ((await meta(LOOK_KEY)) === look) return;
      await putMeta(LOOK_KEY, look);
      mirrorLook(look);
    } catch {
      // 写せなくても、同期は止めない（次に届いたときにまた試す）
    }
  }

  async function tryApply(state: EntityState): Promise<Applied> {
    const spec = SPEC_BY_TYPE.get(state.entity_type as SyncType);
    if (!spec) return 'skipped'; // 知らない種類（あとの版で足すもの）
    try {
      return await applyOne(spec, state);
    } catch {
      // 端末の決まり（一意など）に合わないもの。止まらないように、取っておいて次に試す
      await hold(state);
      return 'held';
    }
  }

  return {
    async deviceId(): Promise<string> {
      const id = await meta('device_id');
      if (!id) throw new Error('device_id がありません');
      return id;
    },

    getMeta: meta,
    setMeta: (key: string, value: string | null) => oneAtATime(db, () => putMeta(key, value)),

    /** まだ送っていない変更（積んだ順） */
    pending: (limit: number) => db.getAllAsync<OutboxRow>(
      `SELECT seq, change_id, entity_type, entity_id, parent_id, op, fields, changed_at, origin FROM sync_outbox
       WHERE status = 'pending' ORDER BY seq LIMIT ?`, [limit],
    ),

    /** 送り終えたもの（accepted・duplicate）を消し、断られたもの（rejected）に印を付ける */
    settle: (sent: string[], rejected: { changeId: string; code: string }[]) => oneAtATime(db, () => db.withTransactionAsync(async () => {
      for (const id of sent) await db.runAsync('DELETE FROM sync_outbox WHERE change_id = ?', [id]);
      for (const r of rejected) {
        await db.runAsync(`UPDATE sync_outbox SET status = 'rejected', error_code = ? WHERE change_id = ?`, [r.code, r.changeId]);
      }
    })),

    async counts(): Promise<{ pending: number; rejected: number }> {
      const rows = await db.getAllAsync<{ status: string; n: number }>(
        'SELECT status, COUNT(*) AS n FROM sync_outbox GROUP BY status', [],
      );
      const n = (s: string) => rows.find((r) => r.status === s)?.n ?? 0;
      return { pending: n('pending'), rejected: n('rejected') };
    },

    /** 同期した相手のアカウント（sub）。まだ同期していなければ null */
    account: () => meta(ACCOUNT_KEY),
    /** 初めて同期するアカウントを覚える */
    rememberAccount: (sub: string) => oneAtATime(db, () => putMeta(ACCOUNT_KEY, sub)),

    /**
     * 新しいアカウント（sub）に切り替える。前のアカウントの受け取りの位置・当てはめた印・送っていない変更は捨てる。
     * send は端末の今の記録を outbox に積み直し（取り込んだ記録は origin = 'import'）、replace は端末の記録を消して
     * 初期の部位と種目だけにし、Health Connect のトークンも消す
     */
    switchAccount: (sub: string, mode: AccountSwitch, nowIso: string) => oneAtATime(db, () => db.withTransactionAsync(async () => {
      await putMeta('applying', '1'); // 消す・入れ直すのを outbox に積まない
      try {
        for (const t of ['sync_outbox', 'sync_seen', 'sync_held']) await db.runAsync(`DELETE FROM ${t}`, []);
        await db.runAsync(`DELETE FROM sync_meta WHERE key IN ('cursor', 'last_synced_at')`, []);
        if (mode === 'replace') {
          // 子から消す（ENTITIES は親が先）
          for (const spec of [...ENTITIES].reverse()) await db.runAsync(`DELETE FROM ${spec.table}`, []);
          await insertSeeds(db, nowIso);
          // Health Connect の取り込みも、初めからやり直す（消した取り込みの記録を、次の取り込みで過去30日から読み直す）
          await db.runAsync(SQL_DELETE_HC_TOKENS, []);
          // 食事の目標の自動計算に使う性別・生まれた年も消す（端末だけに置いている。別の人の記録に混ぜない）
          await db.runAsync(SQL_DELETE_PROFILE, []);
        } else {
          await backfillOutbox(db);
        }
        await putMeta(ACCOUNT_KEY, sub);
      } finally {
        await db.runAsync(`DELETE FROM sync_meta WHERE key = 'applying'`, []);
      }
    })),

    /**
     * 受け取った状態を当てはめる。meta（受け取りの位置など）も同じトランザクションで書く。
     * 当てはめた件数を返す（画面を読み直すかどうかに使う）
     */
    applyStates: (states: EntityState[], metaUpdates: Record<string, string> = {}) => oneAtATime(db, async () => {
      let applied = 0;
      await db.withTransactionAsync(async () => {
        await putMeta('applying', '1');
        try {
          for (const state of states) if ((await tryApply(state)) === 'applied') applied++;
          // 親や項目がそろって、当てはめられるようになったものを当てはめる。
          // 保留の一覧は最初に1回だけ読んで覚え、当てはまったものを外しながら繰り返す
          // （1件当たるたびに全件を読み直して JSON を戻し直すと、保留の件数の二乗に膨らむため。
          //   tryApply は state を書き換えないので、覚えたものをそのまま使い回せる）
          let heldLeft = (await db.getAllAsync<{ state: string }>('SELECT state FROM sync_held ORDER BY seq', []))
            .map((h) => JSON.parse(h.state) as EntityState);
          for (let progress = true; progress && heldLeft.length > 0;) {
            progress = false;
            const remaining: EntityState[] = [];
            for (const state of heldLeft) {
              const result = await tryApply(state);
              if (result === 'applied') { applied++; progress = true; }
              // skipped は、この呼び出しではもう進まない（当てはめ済みで保留の行は消えたか、
              // まだ知らない種類）ので外す。保留の行そのものは消えない（消すのは tryApply の側）
              else if (result === 'held') remaining.push(state);
            }
            heldLeft = remaining;
          }
          for (const [k, v] of Object.entries(metaUpdates)) await putMeta(k, v);
        } finally {
          await db.runAsync(`DELETE FROM sync_meta WHERE key = 'applying'`, []);
        }
      });
      if (applied > 0) await mirrorPulledLook();
      return applied;
    }),
  };
}

export type SyncStore = ReturnType<typeof syncStore>;
