// 同期する対象の種類と、端末の表の対応（docs/vision-design.md の「データ」）。
// ことばの apps/words/db/syncSpec.ts を写し、なりたい自分の種類だけにした。サーバーの services/vision/vision/infrastructure/sync_entities.py（#394）と同じ種類・項目にする。
// 画面がまだない種類（一歩・叶った瞬間・出すアプリなど）も、いま全部を持つ。知らない種類は当てはめずに飛ばすので、
// あとから足すと、それまでに届いた分を受け取り直すことになるため
import type { Bind } from './types';

/** 列の型。bool は SQLite では 0/1、API では true/false。json は SQLite では JSON の文字列、API ではその値 */
export type Kind = 'text' | 'int' | 'real' | 'bool' | 'json';

export type SyncType = 'photo' | 'aspiration' | 'aspiration_version' | 'photo_proposal' | 'practice' | 'small_step' | 'realized_moment' | 'nudge_app' | 'nudge_setting';

export type EntitySpec = {
  type: SyncType;
  table: string;
  /** 項目（API の fields の名前）。端末の列の名前と同じ。受け取った状態は、ここにある項目を当てはめる */
  columns: Record<string, Kind>;
  /** アプリから送る項目。ない種類は columns の全部 */
  sendable?: string[];
  /** create に要る項目。端末に行がないとき、これがそろうまで当てはめない（サーバーの required と同じ） */
  required: string[];
  /** ほかの表を指す項目（その行が端末にないうちは当てはめない。外部キーがあるため） */
  refs?: Record<string, string>;
  /** いっしょに送る項目の組（組のどれかが変わったら、組の全部を update に入れる。サーバーは項目ごとの後勝ちのため） */
  together?: string[][];
  /** アプリから送れる op（nudge_setting は1人に1つで消さない） */
  ops?: ('create' | 'update' | 'delete' | 'restore')[];
};

/** 場面の言葉（版を足すたびに場面に写す。組で送る）。self_image は そのときの自分（v3） */
export const WORD_FIELDS = ['text', 'reaction', 'why', 'short_name', 'self_image'];

/** 分野。null は分けていない */
export const CATEGORIES = ['work', 'family', 'friends', 'solo', 'other'] as const;
export type Category = (typeof CATEGORIES)[number];

/** 親が先の順（当てはめと、端末の記録を消すときの順） */
export const ENTITIES: EntitySpec[] = [
  {
    // 写真の情報（大きさ・どこにあるか）。写真そのものと端末の中の場所（local_uri）は同期しない。
    // URL から選んだ写真（届いた写真）は、クレジット（credit）と元のページ（source_url）を持つ（v2）
    type: 'photo', table: 'photos',
    columns: { width: 'int', height: 'int', storage: 'text', object_key: 'text', credit: 'text', source_url: 'text' },
    required: ['width', 'height', 'storage'],
  },
  {
    type: 'aspiration', table: 'aspirations',
    columns: {
      text: 'text', reaction: 'text', why: 'text', category: 'text', short_name: 'text', photo_id: 'text', hidden: 'bool', origin: 'text',
      self_image: 'text',
    },
    required: ['text', 'origin'],
    refs: { photo_id: 'photos' },
    together: [WORD_FIELDS],
  },
  {
    // 言葉の版。Claude の版は「届いた」（proposed）から始まり、アプリは status・decided_at だけを変える。
    // practices は Claude の版だけが持つ、そのためにすることの案（v3。null は「することは変えない」）
    type: 'aspiration_version', table: 'aspiration_versions',
    columns: {
      aspiration_id: 'text', kind: 'text', text: 'text', reaction: 'text', why: 'text', short_name: 'text', note: 'text', status: 'text', decided_at: 'text',
      self_image: 'text', practices: 'json',
    },
    required: ['aspiration_id', 'kind', 'text', 'status'],
    refs: { aspiration_id: 'aspirations' },
    together: [WORD_FIELDS, ['status', 'decided_at']],
  },
  {
    // 届いた写真（MCP の suggest_photo。v2）。画像の URL とクレジットだけが届き、画像はアプリが端末で読む（lib/photoDownload.ts）。
    // アプリは status・decided_at だけを変える（と、場面と一緒に消す）。読んだ画像の場所（local_uri など）は同期しない
    type: 'photo_proposal', table: 'photo_proposals',
    columns: {
      aspiration_id: 'text', image_url: 'text', credit: 'text', source_page_url: 'text', note: 'text', status: 'text', decided_at: 'text',
    },
    sendable: ['status', 'decided_at'],
    required: ['aspiration_id', 'image_url', 'credit', 'status'],
    refs: { aspiration_id: 'aspirations' },
    together: [['status', 'decided_at']],
    ops: ['update', 'delete'],
  },
  {
    // そのためにすること（v3）。続ける道で、済んだ・進み具合は持たない。最初の一歩は small_step の practice_id で指す
    type: 'practice', table: 'practices',
    columns: { aspiration_id: 'text', text: 'text', sort_order: 'int' },
    required: ['aspiration_id', 'text'],
    refs: { aspiration_id: 'aspirations' },
  },
  {
    // 小さな一歩。practice_id があれば することの最初の一歩、なければ すぐできる一歩（v2 までの形）
    type: 'small_step', table: 'small_steps',
    columns: {
      aspiration_id: 'text', text: 'text', target_kind: 'text', target_url: 'text', target_package: 'text', target_label: 'text',
      minutes: 'int', sort_order: 'int', last_done_on: 'text', practice_id: 'text',
    },
    required: ['aspiration_id', 'text', 'target_kind'],
    refs: { aspiration_id: 'aspirations', practice_id: 'practices' },
    together: [['target_kind', 'target_url', 'target_package', 'target_label']],
  },
  {
    type: 'realized_moment', table: 'realized_moments',
    columns: { aspiration_id: 'text', happened_on: 'text', note: 'text', photo_id: 'text' },
    required: ['aspiration_id', 'happened_on'],
    refs: { aspiration_id: 'aspirations', photo_id: 'photos' },
  },
  {
    // 出すアプリ（ID はパッケージ名から uuid5 で決める。アプリだけが書く）
    type: 'nudge_app', table: 'nudge_apps',
    columns: { package_name: 'text', label: 'text', mode: 'text', sort_order: 'int' },
    required: ['package_name', 'label', 'mode'],
  },
  {
    // 出さない時間（1人に1つ。ID は current）
    type: 'nudge_setting', table: 'nudge_settings',
    columns: { quiet_start: 'text', quiet_end: 'text' },
    required: [],
    ops: ['create', 'update', 'restore'],
  },
];

export const SPEC_BY_TYPE = new Map(ENTITIES.map((s) => [s.type, s]));

/** アプリから送る項目 */
export const sendableOf = (spec: EntitySpec) => spec.sendable ?? Object.keys(spec.columns);

/** SQLite の値（真偽値は 0/1、json は文字列）を API の値にする */
export function toApiFields(spec: EntitySpec, fields: Record<string, Bind>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    const kind = spec.columns[k];
    out[k] = v == null ? v : kind === 'bool' ? v === 1 : kind === 'json' ? JSON.parse(String(v)) : v;
  }
  return out;
}

/** API の値を SQLite の値にする。知らない項目は捨てる */
export function toDbFields(spec: EntitySpec, fields: Record<string, unknown>): Record<string, Bind> {
  const out: Record<string, Bind> = {};
  for (const [k, v] of Object.entries(fields)) {
    const kind = spec.columns[k];
    if (!kind) continue;
    out[k] = kind === 'bool' ? (v ? 1 : 0) : kind === 'json' ? (v == null ? null : JSON.stringify(v)) : (v as Bind);
  }
  return out;
}

/** SQLite で UUID（v4 の形）を作る式。トリガーの中で使う */
export const SQL_UUID = `lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' ||
  substr('89AB', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))`;

/** 列の名前を SQL に書く形（"trigger" のような予約語もそのまま使えるよう、いつも引用符で囲む） */
export const q = (c: string) => `"${c}"`;

/**
 * 表を変えるたびに、変更を outbox に積むトリガー（KARADA と同じ作り）。項目ごとに、変わったものだけを積む。
 * 積むのはアプリから送る項目（sendable）だけ。アプリから送れない op（ops にないもの）は積まない。
 * サーバーから受け取った状態を当てはめるあいだ（sync_meta に applying があるあいだ）は積まない
 */
export function triggerSql(spec: EntitySpec): string {
  const cols = sendableOf(spec);
  const ops = spec.ops ?? ['create', 'update', 'delete', 'restore'];
  const t = `'${spec.type}'`;
  const notApplying = `NOT EXISTS (SELECT 1 FROM sync_meta WHERE key = 'applying')`;
  const insert = `INSERT INTO sync_outbox (change_id, entity_type, entity_id, op, fields, changed_at, origin)`;
  const allFields = `json_object(${cols.map((c) => `'${c}', NEW.${q(c)}`).join(', ')})`;
  const changed = cols.map((c) => `OLD.${q(c)} IS NOT NEW.${q(c)}`).join(' OR ');
  const changedOf = (c: string) => (spec.together?.find((g) => g.includes(c)) ?? [c]).map((x) => `OLD.${q(x)} IS NOT NEW.${q(x)}`).join(' OR ');
  const diff = `(SELECT json_group_object(k, v) FROM (${cols
    .map((c) => `SELECT '${c}' AS k, NEW.${q(c)} AS v WHERE ${changedOf(c)}`).join(' UNION ALL ')}))`;
  const has = (op: string) => ops.includes(op as never);
  const lines = (stmts: string[]) => stmts.filter(Boolean).join('\n  ');
  // アプリが作らない種類（届いた写真）は、作ったときのトリガーを置かない
  return `${has('create') ? `
CREATE TRIGGER sync_${spec.table}_insert AFTER INSERT ON ${spec.table} WHEN ${notApplying}
BEGIN
  ${lines([
    `${insert} VALUES (${SQL_UUID}, ${t}, NEW.id, 'create', ${allFields}, NEW.updated_at, 'app');`,
    has('delete') ? `${insert} SELECT ${SQL_UUID}, ${t}, NEW.id, 'delete', NULL, NEW.deleted_at, 'app' WHERE NEW.deleted_at IS NOT NULL;` : '',
  ])}
END;` : ''}
CREATE TRIGGER sync_${spec.table}_update AFTER UPDATE ON ${spec.table} WHEN ${notApplying}
BEGIN
  ${lines([
    has('restore') ? `${insert} SELECT ${SQL_UUID}, ${t}, NEW.id, 'restore', NULL, NEW.updated_at, 'app'
    WHERE OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL;` : '',
    has('update') ? `${insert} SELECT ${SQL_UUID}, ${t}, NEW.id, 'update', ${diff}, NEW.updated_at, 'app' WHERE ${changed};` : '',
    has('delete') ? `${insert} SELECT ${SQL_UUID}, ${t}, NEW.id, 'delete', NULL, NEW.deleted_at, 'app'
    WHERE OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL;` : '',
  ])}
END;`;
}
