// なりたい場面を読み書きする（一覧 D・はじめて D0・詳細 D1・書く D2・書き直す D2b・出さない・「やった」）。
// 書き込みは serializeWrites で1つずつ順に行い、1回の操作を1つのトランザクションにする（ことば・KARADA のリポジトリと同じ作り）。
// 言葉（text・reaction・why・short_name・self_image）を変えるときは版を1件足し、同じ値を場面に写す（docs/vision-design.md の「なりたい場面」）。
// そのためにすること（practices）と最初の一歩は db/repositories/practices.ts の部品で書く
import type { AspirationInput, PhotoInput } from '@/lib/draft';
import { LIMITS, TargetKind } from '@/lib/steps';
import { serializeWrites } from '../serial';
import type { Category } from '../syncSpec';
import type { Bind, Db, Deps } from '../types';
import { practiceWriter, STEP_COLUMNS, StepRowDb } from './practices';

/** 一覧の1行に要るもの */
export type AspirationItem = {
  id: string;
  text: string;
  shortName: string;
  category: Category | null;
  photoId: string | null;
  /** この端末にある写真のファイル（写真が手元にない端末では null。写真なしのプリントで出す） */
  photoUri: string | null;
  /** URL から選んだ写真のクレジット（本人の写真では ''） */
  photoCredit: string;
  hidden: boolean;
  origin: 'user' | 'claude';
  /** 叶った瞬間の数（落款は1以上かだけで決める） */
  realized: number;
  /** Claude から届いて、まだ選んでいない版か写真があるか */
  proposed: boolean;
  /** 並びのキー（最後に言葉を決めた時刻。なければ作った時刻） */
  sortKey: string;
};

type Row = {
  id: string; text: string | null; short_name: string | null; category: string | null; photo_id: string | null; local_uri: string | null; photo_credit: string | null;
  hidden: number; origin: string | null; realized: number; proposed: number; decided: string | null; created_at: string;
};

const CATEGORY_SET = new Set<string>(['work', 'family', 'friends', 'solo', 'other']);

export function aspirationsRepository(db: Db, deps: Deps) {
  const w = practiceWriter(db, deps.newId);
  const repo = {
    /** 消していない場面の全部（出さないものも）。並びは最近言葉を決めた順 */
    async list(): Promise<AspirationItem[]> {
      const rows = await db.getAllAsync<Row>(`
SELECT a.id, a.text, a.short_name, a.category, a.photo_id, p.local_uri, p.credit AS photo_credit, a.hidden, a.origin, a.created_at,
  (SELECT COUNT(*) FROM realized_moments m WHERE m.aspiration_id = a.id AND m.deleted_at IS NULL) AS realized,
  (EXISTS (SELECT 1 FROM aspiration_versions v WHERE v.aspiration_id = a.id AND v.deleted_at IS NULL AND v.status = 'proposed')
    OR EXISTS (SELECT 1 FROM photo_proposals x WHERE x.aspiration_id = a.id AND x.deleted_at IS NULL AND x.status = 'proposed')) AS proposed,
  (SELECT MAX(COALESCE(v.decided_at, v.created_at)) FROM aspiration_versions v
    WHERE v.aspiration_id = a.id AND v.deleted_at IS NULL AND v.status = 'adopted') AS decided
FROM aspirations a
LEFT JOIN photos p ON p.id = a.photo_id AND p.deleted_at IS NULL
WHERE a.deleted_at IS NULL`, []);
      return rows.map((r): AspirationItem => ({
        id: r.id,
        text: r.text ?? '',
        shortName: r.short_name ?? '',
        category: r.category && CATEGORY_SET.has(r.category) ? (r.category as Category) : null,
        photoId: r.photo_id,
        photoUri: r.local_uri,
        photoCredit: r.photo_credit ?? '',
        hidden: r.hidden === 1,
        origin: r.origin === 'claude' ? 'claude' : 'user',
        realized: r.realized,
        proposed: r.proposed === 1,
        sortKey: r.decided && r.decided > r.created_at ? r.decided : r.created_at,
      })).sort((a, b) => (a.sortKey === b.sortKey ? a.id.localeCompare(b.id) : a.sortKey < b.sortKey ? 1 : -1));
    },

    /** 詳細（D1）。消した場面・ない場面は null */
    async get(id: string): Promise<AspirationDetail | null> {
      const item = (await repo.list()).find((a) => a.id === id);
      if (!item) return null;
      const [row, steps, practices, moments, versions] = await Promise.all([
        db.getFirstAsync<{ reaction: string | null; why: string | null; self_image: string | null }>('SELECT reaction, why, self_image FROM aspirations WHERE id = ?', [id]),
        repo.steps(id),
        repo.practices(id),
        db.getAllAsync<{ id: string; happened_on: string; note: string | null }>(
          `SELECT id, happened_on, note FROM realized_moments WHERE aspiration_id = ? AND deleted_at IS NULL ORDER BY happened_on DESC, created_at DESC`, [id]),
        db.getAllAsync<{ kind: string; at: string }>(
          `SELECT kind, COALESCE(decided_at, created_at) AS at FROM aspiration_versions
           WHERE aspiration_id = ? AND deleted_at IS NULL AND status = 'adopted' ORDER BY at, created_at`, [id]),
      ]);
      return {
        ...item,
        reaction: row?.reaction ?? '',
        why: row?.why ?? '',
        selfImage: row?.self_image ?? '',
        practices,
        steps,
        moments: moments.map((m) => ({ id: m.id, happenedOn: m.happened_on, note: m.note ?? '' })),
        history: versions.map((v) => ({ kind: v.kind as VersionKind, at: v.at })),
      };
    },

    /** すぐできる一歩（することに付けない一歩。並び順の先頭3つ。2つの端末から足して4つになったときも3つだけ出す） */
    async steps(aspirationId: string): Promise<Step[]> {
      const rows = await db.getAllAsync<StepRowDb>(
        `SELECT ${STEP_COLUMNS} FROM small_steps
         WHERE aspiration_id = ? AND practice_id IS NULL AND deleted_at IS NULL ORDER BY sort_order, created_at, id`, [aspirationId]);
      return rows.slice(0, LIMITS.stepsPerAspiration).map(toStep);
    },

    /** そのためにすること（並び順の先頭5つ）と、それぞれの最初の一歩（することごとに並び順の先頭1つ） */
    async practices(aspirationId: string): Promise<Practice[]> {
      const [rows, steps] = await Promise.all([
        db.getAllAsync<{ id: string; text: string | null; sort_order: number | null }>(
          'SELECT id, text, sort_order FROM practices WHERE aspiration_id = ? AND deleted_at IS NULL ORDER BY sort_order, created_at, id', [aspirationId]),
        db.getAllAsync<StepRowDb>(
          `SELECT ${STEP_COLUMNS} FROM small_steps
           WHERE aspiration_id = ? AND practice_id IS NOT NULL AND deleted_at IS NULL ORDER BY sort_order, created_at, id`, [aspirationId]),
      ]);
      return rows.slice(0, LIMITS.practicesPerAspiration).map((r) => {
        const step = steps.find((s) => s.practice_id === r.id);
        return { id: r.id, text: r.text ?? '', sortOrder: r.sort_order ?? 0, step: step ? toStep(step) : null };
      });
    },

    /** 自分で書く（D2）。場面・版（自分で書いた）・一歩・写真を1つのトランザクションで書く。返すのは場面の ID */
    async create(input: AspirationInput): Promise<string> {
      const count = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM aspirations WHERE deleted_at IS NULL', []);
      if ((count?.n ?? 0) >= LIMITS.aspirations) throw new LimitError(`場面は ${LIMITS.aspirations} 件までです`);
      const id = deps.newId();
      const now = deps.now().toISOString();
      await db.withTransactionAsync(async () => {
        const photoId = input.photo ? await insertPhoto(input.photo, now) : null;
        await db.runAsync(
          `INSERT INTO aspirations (id, text, reaction, why, category, short_name, self_image, photo_id, hidden, origin, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 'user', ?, ?)`,
          [id, input.text, input.reaction, input.why, input.category, input.shortName, input.selfImage, photoId, now, now]);
        await insertVersion(id, 'written', input, now);
        for (const [i, p] of input.practices.slice(0, LIMITS.practicesPerAspiration).entries()) {
          const practiceId = await w.insertPractice(id, p.text, i, now);
          if (p.step) await w.insertStep(id, p.step, 0, now, practiceId);
        }
        for (const [i, s] of input.steps.slice(0, LIMITS.stepsPerAspiration).entries()) await w.insertStep(id, s, i, now);
      });
      return id;
    },

    /** 書き直す（D2b）。言葉が変わったら版（書き直した）を足して場面に写す。分野・写真・一歩は変わったものだけ書く */
    async update(id: string, input: AspirationInput): Promise<void> {
      const cur = await db.getFirstAsync<{ text: string | null; reaction: string | null; why: string | null; short_name: string | null; self_image: string | null; category: string | null; photo_id: string | null }>(
        'SELECT text, reaction, why, short_name, self_image, category, photo_id FROM aspirations WHERE id = ? AND deleted_at IS NULL', [id]);
      if (!cur) throw new Error('場面がありません');
      const now = deps.now().toISOString();
      const wordsChanged = (cur.text ?? '') !== input.text || (cur.reaction ?? '') !== input.reaction
        || (cur.why ?? '') !== input.why || (cur.short_name ?? '') !== input.shortName || (cur.self_image ?? '') !== input.selfImage;
      await db.withTransactionAsync(async () => {
        let photoId = cur.photo_id;
        if (input.photo !== undefined) {
          if (cur.photo_id) await db.runAsync('UPDATE photos SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', [now, now, cur.photo_id]);
          photoId = input.photo ? await insertPhoto(input.photo, now) : null;
        }
        const sets: string[] = [];
        const params: Bind[] = [];
        if (wordsChanged) {
          sets.push('text = ?', 'reaction = ?', 'why = ?', 'short_name = ?', 'self_image = ?');
          params.push(input.text, input.reaction, input.why, input.shortName, input.selfImage);
          await insertVersion(id, 'rewritten', input, now);
        }
        if ((cur.category ?? null) !== input.category) { sets.push('category = ?'); params.push(input.category); }
        if (photoId !== cur.photo_id) { sets.push('photo_id = ?'); params.push(photoId); }
        if (sets.length) await db.runAsync(`UPDATE aspirations SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`, [...params, now, id]);

        // そのためにすること：入力にないものは一歩ごと消し、あるものは文・並び・最初の一歩を合わせる
        const practices = await db.getAllAsync<{ id: string; text: string | null; sort_order: number | null }>(
          'SELECT id, text, sort_order FROM practices WHERE aspiration_id = ? AND deleted_at IS NULL', [id]);
        const keepPractices = new Set(input.practices.map((p) => p.id).filter(Boolean));
        for (const e of practices) if (!keepPractices.has(e.id)) await w.deletePractice(e.id, now);
        for (const [i, p] of input.practices.slice(0, LIMITS.practicesPerAspiration).entries()) {
          const e = p.id ? practices.find((x) => x.id === p.id) : undefined;
          let practiceId: string;
          if (!e) {
            practiceId = await w.insertPractice(id, p.text, i, now);
          } else {
            practiceId = e.id;
            if ((e.text ?? '') !== p.text || e.sort_order !== i) {
              await db.runAsync('UPDATE practices SET text = ?, sort_order = ?, updated_at = ? WHERE id = ?', [p.text, i, now, e.id]);
            }
          }
          await w.writePracticeStep(id, practiceId, p.step, now);
        }

        // すぐできる一歩（することに付けない一歩）
        const existing = await db.getAllAsync<StepRowDb>(
          `SELECT ${STEP_COLUMNS} FROM small_steps WHERE aspiration_id = ? AND practice_id IS NULL AND deleted_at IS NULL`, [id]);
        const keep = new Set(input.steps.map((s) => s.id).filter(Boolean));
        for (const e of existing) if (!keep.has(e.id)) await w.deleteStep(e.id, now);
        for (const [i, s] of input.steps.slice(0, LIMITS.stepsPerAspiration).entries()) {
          const e = s.id ? existing.find((x) => x.id === s.id) : undefined;
          if (!e) await w.insertStep(id, s, i, now);
          else await w.updateStep(e, s, i, now);
        }
      });
    },

    /** 出さない（今日のひとつに出さず、一覧では「出さない中」にたたむ）・出す */
    async setHidden(id: string, hidden: boolean): Promise<void> {
      await db.runAsync('UPDATE aspirations SET hidden = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL AND hidden IS NOT ?',
        [hidden ? 1 : 0, deps.now().toISOString(), id, hidden ? 1 : 0]);
    },

    /**
     * この場面を消す（論理削除。版・すること・一歩・叶った瞬間・届いた写真と、場面と叶った瞬間の写真の情報も一緒に消す。KARADA の delete_injury と同じ）。
     * この端末にある写真のファイルの場所（場面・叶った瞬間・読んだ届いた写真）を返す（呼ぶ側が、書き終えてからファイルを消す）
     */
    async remove(id: string): Promise<string[]> {
      const now = deps.now().toISOString();
      const files: string[] = [];
      await db.withTransactionAsync(async () => {
        const photos = await db.getAllAsync<{ id: string; local_uri: string | null }>(`
SELECT p.id, p.local_uri FROM photos p WHERE p.deleted_at IS NULL AND p.id IN (
  SELECT photo_id FROM aspirations WHERE id = ? AND photo_id IS NOT NULL
  UNION SELECT photo_id FROM realized_moments WHERE aspiration_id = ? AND deleted_at IS NULL AND photo_id IS NOT NULL)`, [id, id]);
        const proposals = await db.getAllAsync<{ local_uri: string | null }>(
          'SELECT local_uri FROM photo_proposals WHERE aspiration_id = ? AND deleted_at IS NULL AND local_uri IS NOT NULL', [id]);
        for (const table of ['aspiration_versions', 'small_steps', 'practices', 'realized_moments', 'photo_proposals']) {
          await db.runAsync(`UPDATE ${table} SET deleted_at = ?, updated_at = ? WHERE aspiration_id = ? AND deleted_at IS NULL`, [now, now, id]);
        }
        await db.runAsync('UPDATE aspirations SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', [now, now, id]);
        for (const p of photos) await db.runAsync('UPDATE photos SET deleted_at = ?, updated_at = ? WHERE id = ?', [now, now, p.id]);
        files.push(...[...photos, ...proposals].map((p) => p.local_uri).filter((u): u is string => !!u));
      });
      return files;
    },

    /**
     * 場面の写真だけを変える（共有で受け取った画像を、本人が選んだ場面に付ける）。前の写真の情報は消す（論理削除）が、
     * ファイルは残すので、undoPhoto で元に戻せる。返すのは元に戻すのに要るもの
     */
    async setPhoto(id: string, photo: PhotoInput): Promise<PhotoChange> {
      const now = deps.now().toISOString();
      let change: PhotoChange | null = null;
      await db.withTransactionAsync(async () => {
        const cur = await db.getFirstAsync<{ photo_id: string | null }>('SELECT photo_id FROM aspirations WHERE id = ? AND deleted_at IS NULL', [id]);
        if (!cur) throw new Error('場面がありません');
        if (cur.photo_id) await db.runAsync('UPDATE photos SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', [now, now, cur.photo_id]);
        const photoId = await insertPhoto(photo, now);
        await db.runAsync('UPDATE aspirations SET photo_id = ?, updated_at = ? WHERE id = ?', [photoId, now, id]);
        change = { aspirationId: id, previousPhotoId: cur.photo_id, photoId };
      });
      return change!;
    },

    /** setPhoto を元に戻す（前の写真の情報を戻し、付けた写真の情報を消す）。そのあと場面の写真を変えていたら何もしない */
    async undoPhoto(change: PhotoChange): Promise<boolean> {
      const now = deps.now().toISOString();
      let undone = false;
      await db.withTransactionAsync(async () => {
        const cur = await db.getFirstAsync<{ photo_id: string | null }>('SELECT photo_id FROM aspirations WHERE id = ? AND deleted_at IS NULL', [change.aspirationId]);
        if (!cur || cur.photo_id !== change.photoId) return;
        if (change.previousPhotoId) await db.runAsync('UPDATE photos SET deleted_at = NULL, updated_at = ? WHERE id = ? AND deleted_at IS NOT NULL', [now, change.previousPhotoId]);
        await db.runAsync('UPDATE aspirations SET photo_id = ?, updated_at = ? WHERE id = ?', [change.previousPhotoId, now, change.aspirationId]);
        await db.runAsync('UPDATE photos SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', [now, now, change.photoId]);
        undone = true;
      });
      return undone;
    },

    /** 「やった」：最後に押した日だけを書く（回数・日の一覧は持たない）。day は日本時間の午前4時で区切った日 */
    async markStepDone(stepId: string, day: string): Promise<void> {
      await db.runAsync('UPDATE small_steps SET last_done_on = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL AND last_done_on IS NOT ?',
        [day, deps.now().toISOString(), stepId, day]);
    },
  };

  async function insertPhoto(p: PhotoInput, now: string): Promise<string> {
    const id = deps.newId();
    await insertPhotoRow(db, id, p, now);
    return id;
  }

  async function insertVersion(aspirationId: string, kind: 'written' | 'rewritten', input: AspirationInput, now: string) {
    await db.runAsync(
      `INSERT INTO aspiration_versions (id, aspiration_id, kind, text, reaction, why, short_name, self_image, note, status, decided_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', 'adopted', ?, ?, ?)`,
      [deps.newId(), aspirationId, kind, input.text, input.reaction, input.why, input.shortName, input.selfImage, now, now, now]);
  }

  return serializeWrites(db, repo, ['create', 'update', 'setHidden', 'remove', 'markStepDone', 'setPhoto', 'undoPhoto']);
}

export type AspirationsRepository = ReturnType<typeof aspirationsRepository>;

/** 場面の写真を変えたこと（共有で受け取った画像。元に戻すのに使う） */
export type PhotoChange = { aspirationId: string; previousPhotoId: string | null; photoId: string };

/** 写真の情報を1行足す（端末に置いた写真。URL から選んだ写真はクレジットと元のページも） */
export async function insertPhotoRow(db: Db, id: string, p: PhotoInput, now: string): Promise<void> {
  await db.runAsync(
    `INSERT INTO photos (id, width, height, storage, object_key, local_uri, credit, source_url, created_at, updated_at)
     VALUES (?, ?, ?, 'device', NULL, ?, ?, ?, ?, ?)`,
    [id, Math.max(1, Math.round(p.width)), Math.max(1, Math.round(p.height)), p.uri, p.credit || null, p.sourceUrl || null, now, now]);
}

/** 場面の数の上限を超えたとき */
export class LimitError extends Error {}

export type VersionKind = 'written' | 'rewritten' | 'claude_drafted' | 'claude_reviewed';

export type Step = {
  id: string;
  text: string;
  targetKind: TargetKind;
  targetUrl: string;
  targetPackage: string;
  targetLabel: string;
  minutes: number;
  sortOrder: number;
  /** 最後に「やった」を押した日（YYYY-MM-DD）。まだなら null */
  lastDoneOn: string | null;
};

export type Moment = { id: string; happenedOn: string; note: string };

/** そのためにすること（続ける道。済んだ・進み具合は持たない）と、その最初の一歩 */
export type Practice = { id: string; text: string; sortOrder: number; step: Step | null };

export type AspirationDetail = AspirationItem & {
  reaction: string;
  why: string;
  /** そのときの自分（その場面でできること・どんな人か） */
  selfImage: string;
  /** そのためにすること（並び順。5つまで） */
  practices: Practice[];
  /** すぐできる一歩（することに付けない一歩。前からある形。3つまで） */
  steps: Step[];
  moments: Moment[];
  /** 言葉の移り変わり（選んだ版を古い順。at は選んだ時刻） */
  history: { kind: VersionKind; at: string }[];
};

const KINDS = new Set(['none', 'url', 'app']);

function toStep(r: StepRowDb): Step {
  return {
    id: r.id, text: r.text ?? '', targetKind: (KINDS.has(r.target_kind ?? '') ? r.target_kind : 'none') as TargetKind,
    targetUrl: r.target_url ?? '', targetPackage: r.target_package ?? '', targetLabel: r.target_label ?? '',
    minutes: r.minutes ?? 5, sortOrder: r.sort_order ?? 0, lastDoneOn: r.last_done_on,
  };
}
