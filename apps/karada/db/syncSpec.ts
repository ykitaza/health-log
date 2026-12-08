// 同期する対象の種類と、端末の表の対応（docs/sync-design.md の「対象」）。
// サーバーの筋トレの種類（services/training/training/infrastructure/sync_entities.py）と、
// 食事の種類（services/meals/meals/infrastructure/sync_entities.py）と同じ項目・必須の項目にする
import type { Bind } from './types';

/**
 * 列の型。bool は SQLite では 0/1、API では true/false。
 * json は SQLite では JSON の文字列、API ではその値（いつものの品目の一覧、目標の targets）
 */
export type Kind = 'text' | 'int' | 'real' | 'bool' | 'json';

export type SyncType = 'body_part' | 'exercise' | 'workout_entry' | 'workout_set' | 'body_record' | 'setting'
  | 'meal' | 'meal_item' | 'meal_template' | 'nutrition_goal' | 'day_type' | 'sleep_session' | 'heart_rate_day' | 'step_day' | 'report'
  | 'injury' | 'injury_review' | 'phase';

export type EntitySpec = {
  type: SyncType;
  table: string;
  /** 項目（API の fields の名前）。端末の列の名前と同じ */
  columns: Record<string, Kind>;
  /** create に要る項目。端末に行がないとき、これがそろうまで当てはめない */
  required: string[];
  /** ほかの表を指す項目（その行が端末にないうちは当てはめない。外部キーがあるため） */
  refs?: Record<string, string>;
  /**
   * 親の中でだけ一意な種類（食事の品目）。親の ID を入れる列と、親の表。
   * 端末の行は (親の列, id) で指し、変更には parent_id を付ける。親が端末にないうちは当てはめない
   */
  parent?: { column: string; table: string };
  /**
   * Health Connect から取り込む行の見分け方（ログインの前の記録を outbox に積むときに、origin を 'import' にする）。
   * column の値が equals の行が取り込み。'always' はどの行も取り込み
   */
  imported?: { column: string; equals: string } | 'always';
  /**
   * サーバー（MCP）が書く種類（レポート）。アプリからは消すのと、次の一歩のチェック（next_steps_done）を書くのだけで、
   * サーバーもそれ以外を断る。ログインの前の記録・アカウントを変えたときに outbox に積み直さない（backfillOutbox）
   */
  readOnly?: true;
  /**
   * いっしょに送る項目の組（ケガの部位と左右、状態と直せた日）。組のどれかが変わったら、組の全部を update に入れる。
   * サーバーは項目ごとに後勝ちで当てはめ、組の決まりは同じ変更に両方があるときだけ確かめるため
   */
  together?: string[][];
  /**
   * null のときは送らない項目（サーバーは、ないのを null と同じに読む）。あとの版で足した項目を、まだその項目を知らない
   * サーバー（知らない項目は断る）へ送らないため。種目の筋肉（版21）：アプリの OTA がサーバーのデプロイより先に届いても、
   * 筋肉を決めていない種目の作成を断られない（断った変更は送り直されないので、種目と記録がサーバーに届かなくなる）
   */
  omitNull?: string[];
};

/** 筋トレ・体組成・設定（版2のマイグレーションで、トリガーを作った種類）。版2・版4のマイグレーションは、この形でトリガーを作る */
export const TRAINING_ENTITIES_V2: EntitySpec[] = [
  {
    type: 'body_part', table: 'body_parts',
    columns: { name: 'text', sort_order: 'int', hidden: 'bool' },
    required: ['name', 'sort_order', 'hidden'],
  },
  {
    type: 'exercise', table: 'exercises',
    columns: { body_part_id: 'text', name: 'text', record_type: 'text', sort_order: 'int', hidden: 'bool' },
    required: ['body_part_id', 'name', 'record_type', 'sort_order', 'hidden'],
    refs: { body_part_id: 'body_parts' },
  },
  {
    type: 'workout_entry', table: 'workout_entries',
    columns: { date: 'text', exercise_id: 'text', sort_order: 'int' },
    required: ['date', 'exercise_id', 'sort_order'],
    refs: { exercise_id: 'exercises' },
  },
  {
    type: 'workout_set', table: 'workout_sets',
    columns: { entry_id: 'text', set_index: 'int', weight_kg: 'real', reps: 'int', memo: 'text', done: 'bool' },
    required: ['entry_id', 'set_index', 'reps'],
    refs: { entry_id: 'workout_entries' },
  },
  {
    type: 'body_record', table: 'body_records',
    columns: {
      date: 'text', measured_at: 'text', weight_kg: 'real', body_fat_pct: 'real', muscle_pct: 'real',
      lean_mass_kg: 'real', waist_cm: 'real', memo: 'text', source: 'text', external_id: 'text', origin_package: 'text',
    },
    required: ['date', 'measured_at', 'source'],
    imported: { column: 'source', equals: 'health_connect' },
  },
  {
    type: 'setting', table: 'settings',
    columns: { value: 'text' },
    required: ['value'],
  },
];

/** 食事（版3のマイグレーションで、表とトリガーを作った種類）。版3・版4のマイグレーションは、この形でトリガーを作る */
export const MEAL_ENTITIES_V3: EntitySpec[] = [
  {
    type: 'meal', table: 'meals',
    columns: { date: 'text', slot: 'text', time: 'text', description: 'text', source: 'text' },
    required: ['date', 'slot', 'description', 'source'],
  },
  {
    type: 'meal_item', table: 'meal_items',
    columns: {
      name: 'text', amount: 'real', unit: 'text', kcal: 'real', protein_g: 'real', fat_g: 'real', carbs_g: 'real',
      confidence: 'text', sort_order: 'int',
    },
    required: ['name', 'amount', 'unit', 'kcal', 'protein_g', 'fat_g', 'carbs_g', 'confidence', 'sort_order'],
    parent: { column: 'meal_id', table: 'meals' },
  },
  {
    type: 'meal_template', table: 'meal_templates',
    columns: { name: 'text', items: 'json' },
    required: ['name', 'items'],
  },
  {
    type: 'nutrition_goal', table: 'nutrition_goals',
    columns: {
      policy: 'text', body_weight_kg: 'real', protein_per_kg: 'real', targets: 'json', eating_style: 'text', target_weight_kg: 'real',
    },
    required: ['policy'],
  },
  {
    type: 'day_type', table: 'day_types',
    columns: { day_type: 'text' },
    required: ['day_type'],
  },
];

/**
 * Health Connect から取り込むもの（版5で睡眠、版6で心拍の日のまとめ、版11で歩数の日の合計）。サーバーの筋トレの種類（training.*）として同期する。
 * どれも取り込みだけで作る（手入力はない）
 */
export const HEALTH_ENTITIES: EntitySpec[] = [
  {
    type: 'sleep_session', table: 'sleep_sessions',
    columns: {
      date: 'text', start_at: 'text', end_at: 'text', asleep_min: 'int', awake_min: 'int',
      source: 'text', external_id: 'text', origin_package: 'text',
    },
    required: ['date', 'start_at', 'end_at', 'asleep_min', 'awake_min', 'source'],
    imported: { column: 'source', equals: 'health_connect' },
  },
  {
    // 心拍の1日のまとめ（版6）。source の列はなく、どの行も取り込み
    type: 'heart_rate_day', table: 'heart_rate_days',
    columns: { date: 'text', resting_bpm: 'real', avg_bpm: 'real', min_bpm: 'real', max_bpm: 'real', samples: 'int' },
    required: ['date', 'samples'],
    imported: 'always',
  },
  {
    // 歩数の1日の合計（版11）。心拍の日のまとめと同じく、source の列はなく、どの行も取り込み
    type: 'step_day', table: 'step_days',
    columns: { date: 'text', steps: 'int' },
    required: ['date', 'steps'],
    imported: 'always',
  },
];

/** 版8の形。種目に体重に対する割合（bodyweight_ratio。回数だけの種目の自重の負荷量に使う）を足した。版8のマイグレーションは、この形でトリガーを作る */
export const TRAINING_ENTITIES_V8: EntitySpec[] = TRAINING_ENTITIES_V2.map((s) =>
  s.type === 'exercise' ? { ...s, columns: { ...s.columns, bodyweight_ratio: 'real' } } : s);

/** 版10の形。種目に BIG3 の役（big3）とフォームの動画のリンク（form_video_url）を足した。版10のマイグレーションは、この形でトリガーを作る */
export const TRAINING_ENTITIES_V10: EntitySpec[] = TRAINING_ENTITIES_V8.map((s) =>
  s.type === 'exercise' ? { ...s, columns: { ...s.columns, big3: 'text', form_video_url: 'text' } } : s);

/**
 * 版14の形。体組成から筋肉率（muscle_pct）とウエスト（waist_cm）を外した。
 * 送らず、受け取っても捨てる（toDbFields は知らない項目を捨てる）。版14のマイグレーションは、この形でトリガーを作る
 */
export const TRAINING_ENTITIES_V14: EntitySpec[] = TRAINING_ENTITIES_V10.map((s) =>
  s.type === 'body_record'
    ? { ...s, columns: Object.fromEntries(Object.entries(s.columns).filter(([c]) => c !== 'muscle_pct' && c !== 'waist_cm')) }
    : s);

/**
 * 版19の形。セットにウォームアップの印（warmup。部位の量に数えない）を足した。
 * サーバーは省いてよい項目にしている（前の版のアプリは送らない。ないときは false）。版19のマイグレーションは、この形でトリガーを作る
 */
export const TRAINING_ENTITIES_V19: EntitySpec[] = TRAINING_ENTITIES_V14.map((s) =>
  s.type === 'workout_set' ? { ...s, columns: { ...s.columns, warmup: 'bool' } } : s);

/**
 * 版20の形。種目に補助で効く部位（secondary_part_ids。部位の ID の一覧の JSON。部位の量に 0.5 セットずつ足す）を足した。
 * NULL は既定（初期の種目は db/seed.ts の SEED_SECONDARY_PARTS、ほかは なし）、[] は「なし」と決めたもの。
 * サーバーは省いてよい項目にしている（前の版のアプリは送らない）
 */
export const TRAINING_ENTITIES_V20: EntitySpec[] = TRAINING_ENTITIES_V19.map((s) =>
  s.type === 'exercise' ? { ...s, columns: { ...s.columns, secondary_part_ids: 'json' } } : s);

/**
 * 筋トレの今の形。版21で、種目に主・補助の筋肉（primary_muscles・secondary_muscles。筋肉の code の一覧の JSON。lib/muscles.ts。#376）を足した。
 * NULL は決めていない（初期の筋肉か、部位と補助の部位の名前から決める。db/repositories/catalog.ts の exerciseMuscles）。
 * 2 つは組で送る（together：どちらかを変えたら両方。項目ごとの当てはめで、別の変更の主と補助が混ざらないように）。
 * サーバーは省いてよい項目にしている（前の版のアプリは送らない）
 */
export const TRAINING_ENTITIES: EntitySpec[] = TRAINING_ENTITIES_V20.map((s) =>
  s.type === 'exercise'
    ? {
      ...s, columns: { ...s.columns, primary_muscles: 'json', secondary_muscles: 'json' },
      together: [['primary_muscles', 'secondary_muscles']], omitNull: ['primary_muscles', 'secondary_muscles'],
    }
    : s);

/** 版7の形。食事に推定の根拠（basis。MCP が書く。アプリの食事は null）を足した。版7のマイグレーションは、この形でトリガーを作る */
export const MEAL_ENTITIES_V7: EntitySpec[] = MEAL_ENTITIES_V3.map((s) =>
  s.type === 'meal' ? { ...s, columns: { ...s.columns, basis: 'text' } } : s);

/**
 * 食事の今の形。版18で、品目に食事のスコアに使う推定（SV・食物繊維・食塩相当量・純アルコール・菓子と嗜好飲料か。MCP で AI が付ける。
 * どれも省ける。NULL は推定していない）を足した。サーバーの sync_entities.py の _ItemCore と同じ項目。いつものの品目は items（JSON）の中に入る
 */
export const MEAL_ENTITIES: EntitySpec[] = MEAL_ENTITIES_V7.map((s) =>
  s.type === 'meal_item'
    ? {
      ...s, columns: {
        ...s.columns, sv_staple: 'real', sv_side: 'real', sv_main: 'real', sv_dairy: 'real', sv_fruit: 'real',
        fiber_g: 'real', salt_g: 'real', alcohol_g: 'real', is_snack_or_sweet_drink: 'bool',
      },
    }
    : s);

/** レポート（版7）。MCP の save_report だけが作る。highlights と next_steps は SQLite では JSON の文字列 */
export const REPORT_ENTITIES_V7: EntitySpec[] = [
  {
    type: 'report', table: 'reports',
    columns: {
      title: 'text', body: 'text', kind: 'text', period_start: 'text', period_end: 'text',
      overall_tone: 'text', headline: 'text', highlights: 'json', next_steps: 'json',
    },
    required: ['title', 'body', 'kind'],
    readOnly: true,
  },
];

/** 版9の形。つながり（links）と目標の見直し（review）を足した（どちらも JSON の文字列。ないレポートは NULL） */
export const REPORT_ENTITIES_V9: EntitySpec[] = REPORT_ENTITIES_V7.map((s) => ({ ...s, columns: { ...s.columns, links: 'json', review: 'json' } }));

/**
 * 版12の形。済んだ次の一歩の番号（next_steps_done。JSON の文字列。チェックしていなければ NULL）を足した。
 * アプリが書くのはこの項目だけ（ホームの「今週やること」とレポートの中身のチェック）
 */
export const REPORT_ENTITIES_V12: EntitySpec[] = REPORT_ENTITIES_V9.map((s) => ({ ...s, columns: { ...s.columns, next_steps_done: 'json' } }));

/**
 * レポートの今の形。版16で、どのフェーズの振り返りか（phase_id。kind が phase のときだけ。ほかは NULL）を足した。
 * MCP の save_report だけが書く（アプリは書かない）
 */
export const REPORT_ENTITIES: EntitySpec[] = REPORT_ENTITIES_V12.map((s) => ({ ...s, columns: { ...s.columns, phase_id: 'text' } }));

/**
 * ケガの記録と振り返り（版13）。サーバーの services/training/training/infrastructure/sync_entities.py の InjuryFields・InjuryReviewFields と
 * 同じ項目・必須の項目。親（ケガ）が先。文字の項目は NULL にしない（サーバーは str。空はよい）
 */
export const INJURY_ENTITIES: EntitySpec[] = [
  {
    type: 'injury', table: 'injuries',
    columns: {
      occurred_on: 'text', site: 'text', side: 'text', exercise_id: 'text', phase: 'text', symptom: 'text', cause: 'text', fix: 'text',
      status: 'text', fixed_on: 'text',
    },
    required: ['occurred_on', 'site', 'status'],
    refs: { exercise_id: 'exercises' },
    together: [['site', 'side'], ['status', 'fixed_on']],
  },
  {
    type: 'injury_review', table: 'injury_reviews',
    columns: { injury_id: 'text', date: 'text', result: 'text', note: 'text', exercise_id: 'text' },
    required: ['injury_id', 'date', 'result'],
    refs: { injury_id: 'injuries', exercise_id: 'exercises' },
  },
];

/**
 * フェーズ（版15）。サーバーの services/training/training/infrastructure/sync_entities.py の PhaseFields と同じ項目・必須の項目。
 * アプリだけが書く（MCP は読むだけ）。食事の目標・開始時の記録・目標の変更の履歴は SQLite では JSON の文字列。
 * 止めた通常のフェーズ（paused_phase_id）は、外部キーにも refs にもしない（同じ表を指すので、届く順で当てはめを止めないため。
 * 読む側が、ない ID を無視する）。状態と終えた日、目標と終了日と履歴は、片方だけ変えても組で update に入れる
 */
export const PHASE_ENTITIES_V15: EntitySpec[] = [
  {
    type: 'phase', table: 'phases',
    columns: {
      kind: 'text', direction: 'text', name: 'text', start_date: 'text', end_date: 'text', target_weight_kg: 'real',
      meal_targets: 'json', snapshot: 'json', status: 'text', paused_phase_id: 'text', target_history: 'json', ended_on: 'text',
    },
    required: ['kind', 'start_date', 'status'],
    together: [['status', 'ended_on'], ['target_weight_kg', 'end_date', 'target_history']],
  },
];

/**
 * フェーズの今の形（版17）。開始日を直せるようにしたので、計画の組に開始日と開始時の記録を足した
 * （開始日・終了日・目標・履歴・開始時の記録は、どれか1つが変わっても5つを組で update に入れる。項目ごとの後勝ちで、
 * ほかの端末の古い計画と混ざらないように）
 */
export const PHASE_ENTITIES: EntitySpec[] = PHASE_ENTITIES_V15.map((s) => ({
  ...s, together: [['status', 'ended_on'], ['start_date', 'end_date', 'target_weight_kg', 'target_history', 'snapshot']],
}));

export const ENTITIES: EntitySpec[] = [
  ...TRAINING_ENTITIES, ...MEAL_ENTITIES, ...HEALTH_ENTITIES, ...REPORT_ENTITIES, ...INJURY_ENTITIES, ...PHASE_ENTITIES,
];

/**
 * 性別の設定の同期の ID（値は male か female。設定していなければ行を作らない）。サーバーの食事のスコアが、性別で変わる目安
 * （食塩・純アルコール・食物繊維）に使う（services/composition/composition/body_data.py の SEX_SETTING）
 */
export const SEX_SETTING_ID = 'sex';

export const SPEC_BY_TYPE = new Map(ENTITIES.map((s) => [s.type, s]));

/** SQLite の値（真偽値は 0/1、json は文字列）を API の値にする */
export function toApiFields(spec: EntitySpec, fields: Record<string, Bind>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    const kind = spec.columns[k];
    if (v == null && spec.omitNull?.includes(k)) continue;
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
    // 真偽値の null は null のまま（品目の「菓子・嗜好飲料か」は null が「推定していない」で、false とは違う）
    out[k] = kind === 'bool' ? (v == null ? null : v ? 1 : 0) : kind === 'json' ? (v == null ? null : JSON.stringify(v)) : (v as Bind);
  }
  return out;
}

/** SQLite で UUID（v4 の形）を作る式。トリガーの中で使う */
export const SQL_UUID = `lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' ||
  substr('89AB', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))`;

/** 取り込みが書いているあいだは 'import'、ほかは 'app'（トリガーと backfillOutbox で使う） */
export const SQL_ORIGIN = `CASE WHEN EXISTS (SELECT 1 FROM sync_meta WHERE key = 'importing') THEN 'import' ELSE 'app' END`;

/**
 * 表を変えるたびに、変更を outbox に積むトリガー。項目ごとに、変わったものだけを積む。
 * changed_at は行の updated_at（削除は deleted_at）。サーバーから受け取った状態を当てはめるあいだ
 * （sync_meta に applying があるあいだ）は積まない。
 * origin（版4で outbox に足した）は、Health Connect の取り込みが書くあいだ（sync_meta に importing があるあいだ）は
 * 'import'、ほかは 'app'。版3までのマイグレーションは、その版の形（withOrigin = false）で作る
 */
export function triggerSql(spec: EntitySpec, withOrigin = true): string {
  const cols = Object.keys(spec.columns);
  const t = `'${spec.type}'`;
  const notApplying = `NOT EXISTS (SELECT 1 FROM sync_meta WHERE key = 'applying')`;
  // 親の中でだけ一意な種類（食事の品目）は、親の ID も積む（版3で outbox に parent_id を足した。版2の種類は今のまま）
  const parent = spec.parent ? `NEW.${spec.parent.column}, ` : '';
  const insert = `INSERT INTO sync_outbox (change_id, entity_type, entity_id, ${spec.parent ? 'parent_id, ' : ''}op, fields, changed_at${withOrigin ? ', origin' : ''})`;
  const origin = withOrigin ? `, ${SQL_ORIGIN}` : '';
  const allFields = `json_object(${cols.map((c) => `'${c}', NEW.${c}`).join(', ')})`;
  const changed = cols.map((c) => `OLD.${c} IS NOT NEW.${c}`).join(' OR ');
  // 組（together）の項目は、組のどれかが変わったら入れる
  const changedOf = (c: string) => (spec.together?.find((g) => g.includes(c)) ?? [c]).map((x) => `OLD.${x} IS NOT NEW.${x}`).join(' OR ');
  const diff = `(SELECT json_group_object(k, v) FROM (${cols
    .map((c) => `SELECT '${c}' AS k, NEW.${c} AS v WHERE ${changedOf(c)}`).join(' UNION ALL ')}))`;
  return `
CREATE TRIGGER sync_${spec.table}_insert AFTER INSERT ON ${spec.table} WHEN ${notApplying}
BEGIN
  ${insert} VALUES (${SQL_UUID}, ${t}, NEW.id, ${parent}'create', ${allFields}, NEW.updated_at${origin});
  ${insert} SELECT ${SQL_UUID}, ${t}, NEW.id, ${parent}'delete', NULL, NEW.deleted_at${origin} WHERE NEW.deleted_at IS NOT NULL;
END;
CREATE TRIGGER sync_${spec.table}_update AFTER UPDATE ON ${spec.table} WHEN ${notApplying}
BEGIN
  ${insert} SELECT ${SQL_UUID}, ${t}, NEW.id, ${parent}'restore', NULL, NEW.updated_at${origin}
    WHERE OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL;
  ${insert} SELECT ${SQL_UUID}, ${t}, NEW.id, ${parent}'update', ${diff}, NEW.updated_at${origin} WHERE ${changed};
  ${insert} SELECT ${SQL_UUID}, ${t}, NEW.id, ${parent}'delete', NULL, NEW.deleted_at${origin}
    WHERE OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL;
END;`;
}
