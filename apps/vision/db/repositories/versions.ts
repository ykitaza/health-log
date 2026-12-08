// 言葉の版（Claude から届いた言葉 D5・言葉の移り変わり・見直すときに渡すもの D4）。docs/vision-design.md の「言葉の版」
// アプリは、Claude の版（考えた・見直した）の status・decided_at だけを変える。選んだときは場面の言葉に写す
import { isVersionKind, parsePracticeDrafts, PracticeDraft, VersionKind, Words } from '@/lib/versions';
import type { Db } from '../types';
import { draftStepInput, practiceWriter, STEP_COLUMNS, StepRowDb } from './practices';

/** Claude から届いて、まだ選んでいない版（場面ごとに新しい1つ） */
export type Proposal = {
  id: string;
  aspirationId: string;
  kind: VersionKind;
  /** 届いた言葉 */
  words: Words;
  /** 場面のいまの言葉 */
  current: Words;
  /** 届いたすることの案。null は「することは変えない」 */
  practices: PracticeDraft[] | null;
  /** 場面のいまのすること（案と比べる） */
  currentPractices: PracticeDraft[];
  note: string;
  createdAt: string;
};

/** 言葉の移り変わりの1つ（この言葉にした版） */
export type HistoryItem = { id: string; kind: VersionKind; words: Words; note: string; at: string };

/** 見直すときに渡せるもの（D4 のチェックの行を出すか） */
export type ReviewSources = { hasWhy: boolean; steps: number; moments: number };

type VersionRow = {
  id: string; aspiration_id: string; kind: string; text: string | null; reaction: string | null; why: string | null; short_name: string | null;
  self_image: string | null; practices: string | null; note: string | null; status: string; decided_at: string | null; created_at: string;
};
type ProposalRow = VersionRow & {
  a_text: string | null; a_reaction: string | null; a_why: string | null; a_short_name: string | null; a_self_image: string | null;
};

const words = (r: { text: string | null; reaction: string | null; why: string | null; short_name: string | null; self_image: string | null }): Words =>
  ({ text: r.text ?? '', reaction: r.reaction ?? '', why: r.why ?? '', shortName: r.short_name ?? '', selfImage: r.self_image ?? '' });

/** 版の ID の作り方の既定（テストで versionsRepository(db, now) と呼んだとき。アプリは createRepositories が deps.newId を渡す） */
const randomId = () => 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

const PROPOSALS = `
SELECT v.*, a.text AS a_text, a.reaction AS a_reaction, a.why AS a_why, a.short_name AS a_short_name, a.self_image AS a_self_image
FROM aspiration_versions v JOIN aspirations a ON a.id = v.aspiration_id AND a.deleted_at IS NULL
WHERE v.deleted_at IS NULL AND v.status = 'proposed' AND v.kind IN ('claude_drafted', 'claude_reviewed')`;

export function versionsRepository(db: Db, now: () => Date = () => new Date(), newId: () => string = randomId) {
  const w = practiceWriter(db, newId);

  /** 場面のいまのすること（案と同じ形。最初の一歩はすることごとに先頭1つ） */
  async function currentPractices(aspirationId: string): Promise<(PracticeDraft & { id: string; stepId: string | null })[]> {
    const rows = await db.getAllAsync<{ id: string; text: string | null }>(
      'SELECT id, text FROM practices WHERE aspiration_id = ? AND deleted_at IS NULL ORDER BY sort_order, created_at, id', [aspirationId]);
    const steps = await db.getAllAsync<StepRowDb>(
      `SELECT ${STEP_COLUMNS} FROM small_steps WHERE aspiration_id = ? AND practice_id IS NOT NULL AND deleted_at IS NULL ORDER BY sort_order, created_at, id`,
      [aspirationId]);
    return rows.slice(0, 5).map((r) => {
      const s = steps.find((x) => x.practice_id === r.id);
      return {
        id: r.id, text: r.text ?? '', stepId: s?.id ?? null,
        firstStep: s ? {
          text: s.text ?? '', minutes: s.minutes ?? 5, targetKind: (s.target_kind ?? 'none') as never,
          targetUrl: s.target_url ?? '', targetPackage: s.target_package ?? '', targetLabel: s.target_label ?? '',
        } : null,
      };
    });
  }

  const toProposal = async (r: ProposalRow): Promise<Proposal> => ({
    id: r.id, aspirationId: r.aspiration_id, kind: isVersionKind(r.kind) ? r.kind : 'claude_reviewed',
    words: words(r), current: words({ text: r.a_text, reaction: r.a_reaction, why: r.a_why, short_name: r.a_short_name, self_image: r.a_self_image }),
    practices: parsePracticeDrafts(r.practices),
    currentPractices: (await currentPractices(r.aspiration_id)).map(({ text, firstStep }) => ({ text, firstStep })),
    note: r.note ?? '', createdAt: r.created_at,
  });
  /** 場面ごとに新しい1つ（古いものは選ぶまで残す。設計メモのとおり自動では kept にしない） */
  const newestPerAspiration = (rows: ProposalRow[]) => {
    const seen = new Set<string>();
    return Promise.all(rows.filter((r) => (seen.has(r.aspiration_id) ? false : (seen.add(r.aspiration_id), true))).map(toProposal));
  };

  /**
   * 見直した することの案を、場面のすることに写す。文が同じすることは残し（「やった」の日も）、並びと最初の一歩を合わせる。
   * 案にないすることは一歩ごと消し、新しいものは足す。案の最初の一歩がないときは、今の一歩を残す（本人の一歩を消さない）。
   * すぐできる一歩（することに付けない一歩）は変えない
   */
  async function applyPractices(aspirationId: string, drafts: PracticeDraft[], at: string) {
    const current = await currentPractices(aspirationId);
    const used = new Set<string>();
    const matched = drafts.map((d) => {
      const m = current.find((c) => !used.has(c.id) && c.text.trim() === d.text.trim());
      if (m) used.add(m.id);
      return m;
    });
    for (const c of current) if (!used.has(c.id)) await w.deletePractice(c.id, at);
    for (const [i, d] of drafts.slice(0, 5).entries()) {
      const m = matched[i];
      const step = d.firstStep ? draftStepInput(d.firstStep) : null;
      if (!m) {
        const practiceId = await w.insertPractice(aspirationId, d.text, i, at);
        if (step) await w.insertStep(aspirationId, step, 0, at, practiceId);
        continue;
      }
      await db.runAsync('UPDATE practices SET sort_order = ?, updated_at = ? WHERE id = ? AND sort_order IS NOT ?', [i, at, m.id, i]);
      if (!step) continue;
      // 同じ文の一歩は書き直し（開く先・分）、違う文なら入れ替える
      const sameText = m.firstStep && m.firstStep.text.trim() === step.text.trim();
      await w.writePracticeStep(aspirationId, m.id, sameText && m.stepId ? { ...step, id: m.stepId } : step, at);
    }
  }

  return {
    /** 届いた版（場面ごとに新しい1つ、新しい順）。kind を渡すと、その種類の版だけから選ぶ */
    async proposals(kind?: 'claude_drafted' | 'claude_reviewed'): Promise<Proposal[]> {
      const rows = kind
        ? await db.getAllAsync<ProposalRow>(`${PROPOSALS} AND v.kind = ? ORDER BY v.created_at DESC, v.id DESC`, [kind])
        : await db.getAllAsync<ProposalRow>(`${PROPOSALS} ORDER BY v.created_at DESC, v.id DESC`, []);
      return newestPerAspiration(rows);
    },

    /** その場面に届いた版のうち、新しい1つ */
    async proposalFor(aspirationId: string): Promise<Proposal | null> {
      const rows = await db.getAllAsync<ProposalRow>(`${PROPOSALS} AND v.aspiration_id = ? ORDER BY v.created_at DESC, v.id DESC LIMIT 1`, [aspirationId]);
      return rows.length ? await toProposal(rows[0]) : null;
    },

    /**
     * 届いた版を選ぶ（D5）。adopted は「この言葉にする」、kept は「今のままにする」。
     * 見直した版を adopted にしたら、場面の言葉に写す（Claude と考えた版は、場面がもうその言葉を持つ）。
     * Claude と考えた版を kept にしたら、場面は消さずに「出さない中」に入れる（hidden）。
     * もう選んだ版（proposed でない）なら何もしない
     */
    async decide(versionId: string, choice: 'adopted' | 'kept'): Promise<void> {
      await db.withTransactionAsync(async () => {
        const v = await db.getFirstAsync<VersionRow>(
          `SELECT * FROM aspiration_versions WHERE id = ? AND deleted_at IS NULL AND status = 'proposed'`, [versionId]);
        if (!v) return;
        const at = now().toISOString();
        await db.runAsync('UPDATE aspiration_versions SET status = ?, decided_at = ?, updated_at = ? WHERE id = ?', [choice, at, at, versionId]);
        if (choice === 'adopted' && v.kind === 'claude_reviewed') {
          await db.runAsync('UPDATE aspirations SET text = ?, reaction = ?, why = ?, short_name = ?, self_image = ?, updated_at = ? WHERE id = ?',
            [v.text ?? '', v.reaction ?? '', v.why ?? '', v.short_name ?? '', v.self_image ?? '', at, v.aspiration_id]);
          const drafts = parsePracticeDrafts(v.practices);
          if (drafts) await applyPractices(v.aspiration_id, drafts, at);
        }
        if (choice === 'kept' && v.kind === 'claude_drafted') {
          await db.runAsync('UPDATE aspirations SET hidden = 1, updated_at = ? WHERE id = ? AND hidden = 0', [at, v.aspiration_id]);
        }
      });
    },

    /** 言葉の移り変わり（この言葉にした版を古い順に。今のままにした版は入れない） */
    async history(aspirationId: string): Promise<HistoryItem[]> {
      const rows = await db.getAllAsync<VersionRow>(
        `SELECT * FROM aspiration_versions WHERE aspiration_id = ? AND deleted_at IS NULL AND status = 'adopted'
         ORDER BY COALESCE(decided_at, created_at), created_at, rowid`, [aspirationId]);
      return rows.filter((r) => isVersionKind(r.kind))
        .map((r) => ({ id: r.id, kind: r.kind as VersionKind, words: words(r), note: r.note ?? '', at: r.decided_at ?? r.created_at }));
    },

    /** 見直すときに渡せるもの */
    async reviewSources(aspirationId: string): Promise<ReviewSources> {
      const r = await db.getFirstAsync<{ why: string | null; steps: number; moments: number }>(`
SELECT a.why,
  (SELECT COUNT(*) FROM small_steps s WHERE s.aspiration_id = a.id AND s.deleted_at IS NULL)
    + (SELECT COUNT(*) FROM practices p WHERE p.aspiration_id = a.id AND p.deleted_at IS NULL) AS steps,
  (SELECT COUNT(*) FROM realized_moments m WHERE m.aspiration_id = a.id AND m.deleted_at IS NULL) AS moments
FROM aspirations a WHERE a.id = ?`, [aspirationId]);
      return { hasWhy: !!r?.why?.trim(), steps: Math.min(r?.steps ?? 0, 3), moments: r?.moments ?? 0 };
    },
  };
}

export type VersionsRepository = ReturnType<typeof versionsRepository>;
