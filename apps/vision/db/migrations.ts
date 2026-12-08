// マイグレーション。PRAGMA user_version に、当てた最後の版を持つ。
// 版を足すときは、MIGRATIONS の末尾に足す（すでに当てたものは変えない）。
//
// 同期する表は、次の列を持つ（KARADA・ことばと同じ）。
//   id（UUID）、created_at・updated_at（ISO 8601、UTC）、deleted_at（論理削除。NULL なら生きている）
// 文字の項目は NULL も受ける（サーバーから NULL が届いても当てはめが止まらないように。読むときに '' にする）。
// 種類と項目は docs/vision-design.md の「データ」
import { ENTITIES, EntitySpec, q, sendableOf, SPEC_BY_TYPE, SQL_UUID, triggerSql } from './syncSpec';
import type { Bind, Db } from './types';

export type Migration = { version: number; up: (db: Db, nowIso: string) => Promise<void> };

/** 版 3 で足した列（そのときの自分・することの案・することの最初の一歩） */
const V3_COLUMNS: Record<string, string[]> = { aspiration: ['self_image'], aspiration_version: ['self_image', 'practices'], small_step: ['practice_id'] };

/** 版 3 より前の形（足した列を除く。組・参照からも除く） */
function beforeV3(s: EntitySpec): EntitySpec {
  const drop = V3_COLUMNS[s.type];
  if (!drop) return s;
  const keep = (c: string) => !drop.includes(c);
  return {
    ...s,
    columns: Object.fromEntries(Object.entries(s.columns).filter(([c]) => keep(c))),
    refs: s.refs && Object.fromEntries(Object.entries(s.refs).filter(([c]) => keep(c))),
    together: s.together?.map((g) => g.filter(keep)),
  };
}

/**
 * 版 1 を当てた当時の種類と項目（版 1 のトリガーはこれで作る）。今の ENTITIES で作ると、あとから足した表（届いた写真・すること）や列
 * （写真のクレジット・そのときの自分など）がまだないうちにトリガーを作ろうとして、はじめて入れた端末で失敗するため
 */
const V1_ENTITIES: EntitySpec[] = ENTITIES
  .filter((s) => s.type !== 'photo_proposal' && s.type !== 'practice')
  .map(beforeV3)
  .map((s) => (s.type === 'photo' ? { ...s, columns: { width: 'int', height: 'int', storage: 'text', object_key: 'text' } } : s));

const SYNC_COLUMNS = `
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT`;

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    up: async (db) => {
      await db.execAsync(`
-- 写真の情報。local_uri は同期しない列（この端末の中のファイルの場所。写真が手元にない端末では NULL）
CREATE TABLE photos (
  id TEXT PRIMARY KEY NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  storage TEXT NOT NULL DEFAULT 'device',
  object_key TEXT,
  local_uri TEXT,${SYNC_COLUMNS}
);
-- なりたい場面
CREATE TABLE aspirations (
  id TEXT PRIMARY KEY NOT NULL,
  text TEXT NOT NULL,
  reaction TEXT,
  why TEXT,
  category TEXT,
  short_name TEXT,
  photo_id TEXT REFERENCES photos(id),
  hidden INTEGER NOT NULL DEFAULT 0,
  origin TEXT NOT NULL DEFAULT 'user',${SYNC_COLUMNS}
);
-- 言葉の版
CREATE TABLE aspiration_versions (
  id TEXT PRIMARY KEY NOT NULL,
  aspiration_id TEXT NOT NULL REFERENCES aspirations(id),
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  reaction TEXT,
  why TEXT,
  short_name TEXT,
  note TEXT,
  status TEXT NOT NULL,
  decided_at TEXT,${SYNC_COLUMNS}
);
CREATE INDEX aspiration_versions_aspiration ON aspiration_versions (aspiration_id);
-- 小さな一歩
CREATE TABLE small_steps (
  id TEXT PRIMARY KEY NOT NULL,
  aspiration_id TEXT NOT NULL REFERENCES aspirations(id),
  text TEXT NOT NULL,
  target_kind TEXT NOT NULL DEFAULT 'none',
  target_url TEXT,
  target_package TEXT,
  target_label TEXT,
  minutes INTEGER NOT NULL DEFAULT 5,
  sort_order INTEGER NOT NULL DEFAULT 0,
  last_done_on TEXT,${SYNC_COLUMNS}
);
CREATE INDEX small_steps_aspiration ON small_steps (aspiration_id);
-- 叶った瞬間
CREATE TABLE realized_moments (
  id TEXT PRIMARY KEY NOT NULL,
  aspiration_id TEXT NOT NULL REFERENCES aspirations(id),
  happened_on TEXT NOT NULL,
  note TEXT,
  photo_id TEXT REFERENCES photos(id),${SYNC_COLUMNS}
);
CREATE INDEX realized_moments_aspiration ON realized_moments (aspiration_id);
-- 出すアプリと、出さない時間
CREATE TABLE nudge_apps (
  id TEXT PRIMARY KEY NOT NULL,
  package_name TEXT NOT NULL,
  label TEXT NOT NULL,
  mode TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,${SYNC_COLUMNS}
);
CREATE TABLE nudge_settings (
  id TEXT PRIMARY KEY NOT NULL,
  quiet_start TEXT,
  quiet_end TEXT,${SYNC_COLUMNS}
);

-- 同期（KARADA・ことばと同じ作り。docs/sync-design.md の「アプリの同期」）
CREATE TABLE sync_outbox (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  change_id TEXT NOT NULL UNIQUE,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  parent_id TEXT,
  op TEXT NOT NULL CHECK (op IN ('create', 'update', 'delete', 'restore')),
  fields TEXT,
  changed_at TEXT NOT NULL,
  origin TEXT NOT NULL DEFAULT 'app' CHECK (origin IN ('app', 'import')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'rejected')),
  error_code TEXT
);
CREATE INDEX sync_outbox_entity ON sync_outbox (entity_type, entity_id);
CREATE TABLE sync_meta (key TEXT PRIMARY KEY NOT NULL, value TEXT);
CREATE TABLE sync_seen (
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  PRIMARY KEY (entity_type, entity_id)
);
CREATE TABLE sync_held (
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  state TEXT NOT NULL,
  PRIMARY KEY (entity_type, entity_id)
);
INSERT INTO sync_meta (key, value) VALUES ('device_id', ${SQL_UUID});
`);
      for (const spec of V1_ENTITIES) await db.execAsync(triggerSql(spec));
    },
  },
  {
    // 届いた写真（MCP の suggest_photo）と、URL から選んだ写真のクレジット。docs/vision-design.md の「届いた写真」
    version: 2,
    up: async (db) => {
      await db.execAsync(`
ALTER TABLE photos ADD COLUMN credit TEXT;
ALTER TABLE photos ADD COLUMN source_url TEXT;
-- 届いた写真。local_uri・local_width・local_height は同期しない列（この端末で読んで縮めた画像。まだ読んでいなければ NULL）
CREATE TABLE photo_proposals (
  id TEXT PRIMARY KEY NOT NULL,
  aspiration_id TEXT NOT NULL REFERENCES aspirations(id),
  image_url TEXT NOT NULL,
  credit TEXT,
  source_page_url TEXT,
  note TEXT,
  status TEXT NOT NULL,
  decided_at TEXT,
  local_uri TEXT,
  local_width INTEGER,
  local_height INTEGER,${SYNC_COLUMNS}
);
CREATE INDEX photo_proposals_aspiration ON photo_proposals (aspiration_id);
-- 写真のトリガーは、項目（credit・source_url）を足して作り直す
DROP TRIGGER IF EXISTS sync_photos_insert;
DROP TRIGGER IF EXISTS sync_photos_update;
-- 版1のアプリは知らない種類（photo_proposal）を飛ばして cursor を進めたので、次の同期でスナップショットから読み直す
-- （当てはめ済みのものは sync_seen の seq で飛ばす）
DELETE FROM sync_meta WHERE key = 'cursor';
`);
      for (const type of ['photo', 'photo_proposal']) await db.execAsync(triggerSql(SPEC_BY_TYPE.get(type as never)!));
    },
  },
  {
    // そのときの自分（self_image）と、そのためにすること（practices）と、することの最初の一歩（small_steps.practice_id）。
    // 前からある一歩は practice_id が NULL のまま（「すぐできる一歩」として残す。書き換えない）
    version: 3,
    up: async (db) => {
      await db.execAsync(`
ALTER TABLE aspirations ADD COLUMN self_image TEXT;
ALTER TABLE aspiration_versions ADD COLUMN self_image TEXT;
-- Claude の版のすることの案（JSON。NULL は「することは変えない」）
ALTER TABLE aspiration_versions ADD COLUMN practices TEXT;
CREATE TABLE practices (
  id TEXT PRIMARY KEY NOT NULL,
  aspiration_id TEXT NOT NULL REFERENCES aspirations(id),
  text TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,${SYNC_COLUMNS}
);
CREATE INDEX practices_aspiration ON practices (aspiration_id);
ALTER TABLE small_steps ADD COLUMN practice_id TEXT REFERENCES practices(id);
CREATE INDEX small_steps_practice ON small_steps (practice_id);
DROP TRIGGER IF EXISTS sync_aspirations_insert;
DROP TRIGGER IF EXISTS sync_aspirations_update;
DROP TRIGGER IF EXISTS sync_aspiration_versions_insert;
DROP TRIGGER IF EXISTS sync_aspiration_versions_update;
DROP TRIGGER IF EXISTS sync_small_steps_insert;
DROP TRIGGER IF EXISTS sync_small_steps_update;
-- 版2のアプリは、知らない種類（practice）と知らない項目（self_image など）を捨てて、当てはめ済み（sync_seen）にしていた。
-- 次の同期でスナップショットから読み直し、場面・版・一歩は当てはめ直す（まだ送っていない端末の値は applyStates が残す）
DELETE FROM sync_meta WHERE key = 'cursor';
DELETE FROM sync_seen WHERE entity_type IN ('aspiration', 'aspiration_version', 'small_step', 'practice');
-- 版2までのサーバーは、開く先のない側を null で送った一歩（target_url・target_package）を断っていた。サーバーが受け付けるように
-- なったので、断られた一歩の変更を送り直す
UPDATE sync_outbox SET status = 'pending', error_code = NULL WHERE status = 'rejected' AND entity_type = 'small_step';
`);
      for (const type of ['aspiration', 'aspiration_version', 'practice', 'small_step']) await db.execAsync(triggerSql(SPEC_BY_TYPE.get(type as never)!));
    },
  },
];

/**
 * 端末の今の記録を outbox に積み直す（別のアカウントに送るとき。KARADA の backfillOutbox と同じ決まり）。
 * 今の値を create で積む（消した行は積まない）。初期の行はない。アプリが作らない種類（届いた写真）は積まない
 */
export async function backfillOutbox(db: Db, specs: EntitySpec[] = ENTITIES.filter((s) => (s.ops ?? ['create']).includes('create'))) {
  for (const spec of specs) {
    const cols = sendableOf(spec);
    const rows = await db.getAllAsync<Record<string, Bind>>(
      `SELECT id, updated_at, deleted_at, ${cols.map(q).join(', ')} FROM ${spec.table} WHERE deleted_at IS NULL ORDER BY created_at, id`, [],
    );
    for (const row of rows) {
      const values = Object.fromEntries(cols.map((c) => [c, row[c]]));
      await db.runAsync(
        `INSERT INTO sync_outbox (change_id, entity_type, entity_id, op, fields, changed_at, origin) VALUES (${SQL_UUID}, ?, ?, 'create', ?, ?, 'app')`,
        [spec.type, row.id as string, JSON.stringify(values), row.updated_at as string],
      );
    }
  }
}

export const LATEST_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

/** まだ当てていないマイグレーションを、版ごとにトランザクションで当てる */
export async function migrate(db: Db, now: () => Date = () => new Date()): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []);
  let current = row?.user_version ?? 0;
  for (const m of MIGRATIONS) {
    if (m.version <= current) continue;
    await db.withTransactionAsync(async () => {
      await m.up(db, now().toISOString());
      await db.execAsync(`PRAGMA user_version = ${m.version}`);
    });
    current = m.version;
  }
  return current;
}
