// 届いた写真（MCP の suggest_photo。docs/vision-design.md の「届いた写真」）。
// サーバーから届くのは画像の URL とクレジットだけ。アプリが端末で画像を読み（lib/photoDownload.ts）、縮めたファイルを local_uri に置く。
// 本人が「この写真にする」を押すまで、場面の写真（aspirations.photo_id）は変えない。アプリが書くのは status・decided_at だけ
import { insertPhotoRow } from './aspirations';
import type { Db, Deps } from '../types';

export type PhotoProposal = {
  id: string;
  aspirationId: string;
  imageUrl: string;
  credit: string;
  sourcePageUrl: string;
  note: string;
  /** この端末で読んで縮めた画像（まだ読んでいなければ null） */
  localUri: string | null;
  width: number | null;
  height: number | null;
  createdAt: string;
};

type Row = {
  id: string; aspiration_id: string; image_url: string; credit: string | null; source_page_url: string | null; note: string | null;
  local_uri: string | null; local_width: number | null; local_height: number | null; created_at: string;
};

const toProposal = (r: Row): PhotoProposal => ({
  id: r.id, aspirationId: r.aspiration_id, imageUrl: r.image_url, credit: r.credit ?? '', sourcePageUrl: r.source_page_url ?? '',
  note: r.note ?? '', localUri: r.local_uri, width: r.local_width, height: r.local_height, createdAt: r.created_at,
});

const PENDING = `
SELECT x.* FROM photo_proposals x JOIN aspirations a ON a.id = x.aspiration_id AND a.deleted_at IS NULL
WHERE x.deleted_at IS NULL AND x.status = 'proposed'`;

export function photoProposalsRepository(db: Db, deps: Deps) {
  return {
    /** その場面に届いた写真のうち、新しい1つ（選んでいないもの） */
    async pendingFor(aspirationId: string): Promise<PhotoProposal | null> {
      const r = await db.getFirstAsync<Row>(`${PENDING} AND x.aspiration_id = ? ORDER BY x.created_at DESC, x.id DESC LIMIT 1`, [aspirationId]);
      return r ? toProposal(r) : null;
    },

    /** まだ画像を読んでいない届いた写真（場面ごとに新しい1つ） */
    async needingDownload(): Promise<PhotoProposal[]> {
      const rows = await db.getAllAsync<Row>(`${PENDING} ORDER BY x.created_at DESC, x.id DESC`, []);
      const seen = new Set<string>();
      return rows.filter((r) => (seen.has(r.aspiration_id) ? false : (seen.add(r.aspiration_id), true)))
        .filter((r) => !r.local_uri).map(toProposal);
    },

    /** 読んで縮めた画像の場所を覚える（同期しない列。outbox には積まない） */
    async setLocal(id: string, local: { uri: string; width: number; height: number }): Promise<void> {
      await db.runAsync('UPDATE photo_proposals SET local_uri = ?, local_width = ?, local_height = ? WHERE id = ?',
        [local.uri, Math.round(local.width), Math.round(local.height), id]);
    },

    /**
     * 届いた写真を選ぶ。adopted は「この写真にする」（読んだ画像を場面の写真にし、クレジットを写す）、kept は「今のままにする」。
     * 同じ場面のほかの届いた写真（古いもの）も見送る（kept）。もう選んだ写真なら何もしない。
     * 返すのは、もう要らない画像のファイル（呼ぶ側が消す）
     */
    async decide(id: string, choice: 'adopted' | 'kept'): Promise<string[]> {
      const unused: string[] = [];
      await db.withTransactionAsync(async () => {
        const p = await db.getFirstAsync<Row>(`${PENDING} AND x.id = ?`, [id]);
        if (!p) return;
        if (choice === 'adopted' && !p.local_uri) throw new Error('写真をまだ読み込んでいません');
        const at = deps.now().toISOString();
        if (choice === 'adopted') {
          const cur = await db.getFirstAsync<{ photo_id: string | null }>('SELECT photo_id FROM aspirations WHERE id = ?', [p.aspiration_id]);
          if (cur?.photo_id) await db.runAsync('UPDATE photos SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', [at, at, cur.photo_id]);
          const photoId = deps.newId();
          await insertPhotoRow(db, photoId, {
            uri: p.local_uri!, width: p.local_width ?? 1600, height: p.local_height ?? 1200,
            credit: p.credit ?? '', sourceUrl: p.source_page_url ?? '',
          }, at);
          await db.runAsync('UPDATE aspirations SET photo_id = ?, updated_at = ? WHERE id = ?', [photoId, at, p.aspiration_id]);
        } else if (p.local_uri) {
          unused.push(p.local_uri);
        }
        await db.runAsync('UPDATE photo_proposals SET status = ?, decided_at = ?, updated_at = ? WHERE id = ?', [choice, at, at, id]);
        const others = await db.getAllAsync<Row>(`${PENDING} AND x.aspiration_id = ? AND x.id <> ?`, [p.aspiration_id, id]);
        for (const o of others) {
          await db.runAsync("UPDATE photo_proposals SET status = 'kept', decided_at = ?, updated_at = ? WHERE id = ?", [at, at, o.id]);
          if (o.local_uri) unused.push(o.local_uri);
        }
      });
      return unused;
    },
  };
}

export type PhotoProposalsRepository = ReturnType<typeof photoProposalsRepository>;
