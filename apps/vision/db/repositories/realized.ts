// 叶った瞬間（D3 で残す・詳細の「叶った瞬間」で読む）。Claude が MCP の add_realized_moment で足した分も、同期で届いてここで読む
import { displayName } from '@/lib/aspirations';
import type { PhotoInput } from '@/lib/draft';
import { serializeWrites } from '../serial';
import type { Category } from '../syncSpec';
import type { Db, Deps } from '../types';

/** 叶った瞬間の1行 */
export type RealizedMoment = { id: string; happenedOn: string; note: string; createdAt: string;
  /** 写真の情報の ID（付けていなければ null） */
  photoId: string | null;
  /** この端末にある写真（任意。写真が手元にない端末・付けていない瞬間は null） */
  photoUri: string | null };

/** 押した瞬間（D3b）とシートの上に出す、場面のこと */
export type RealizedTarget = { id: string; name: string; category: Category | null; photoUri: string | null };

const CATEGORY_SET = new Set<string>(['work', 'family', 'friends', 'solo', 'other']);

export function realizedRepository(db: Db, deps: Deps) {
  const repo = {
    /** 場面の叶った瞬間（消していないもの）。新しい日が上、同じ日は後に足したものが上 */
    async list(aspirationId: string): Promise<RealizedMoment[]> {
      const rows = await db.getAllAsync<{ id: string; happened_on: string; note: string | null; created_at: string; photo_id: string | null; local_uri: string | null }>(
        `SELECT m.id, m.happened_on, m.note, m.created_at, m.photo_id, p.local_uri FROM realized_moments m
LEFT JOIN photos p ON p.id = m.photo_id AND p.deleted_at IS NULL
WHERE m.aspiration_id = ? AND m.deleted_at IS NULL ORDER BY m.happened_on DESC, m.created_at DESC, m.id DESC`, [aspirationId]);
      return rows.map((r) => ({ id: r.id, happenedOn: r.happened_on, note: r.note ?? '', createdAt: r.created_at, photoId: r.photo_id, photoUri: r.local_uri }));
    },

    /** シートの上の短い名前と、押した瞬間のプリント（写真・分野）。場面が消えていれば null */
    async target(aspirationId: string): Promise<RealizedTarget | null> {
      const r = await db.getFirstAsync<{ id: string; text: string | null; short_name: string | null; category: string | null; local_uri: string | null }>(
        `SELECT a.id, a.text, a.short_name, a.category, p.local_uri FROM aspirations a
LEFT JOIN photos p ON p.id = a.photo_id AND p.deleted_at IS NULL
WHERE a.id = ? AND a.deleted_at IS NULL`, [aspirationId]);
      if (!r) return null;
      return {
        id: r.id,
        name: displayName({ shortName: r.short_name ?? '', text: r.text ?? '' }),
        category: r.category && CATEGORY_SET.has(r.category) ? (r.category as Category) : null,
        photoUri: r.local_uri,
      };
    },

    /** 叶った瞬間を1つ足す（写真は任意。端末だけに置き、同期するのは写真の大きさと storage: device）。足した行の ID を返す */
    async add(input: { aspirationId: string; happenedOn: string; note: string | null; photo?: PhotoInput | null }): Promise<string> {
      const id = deps.newId();
      const at = deps.now().toISOString();
      await db.withTransactionAsync(async () => {
        const photoId = input.photo ? await insertPhoto(input.photo, at) : null;
        await db.runAsync(
          `INSERT INTO realized_moments (id, aspiration_id, happened_on, note, photo_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [id, input.aspirationId, input.happenedOn, input.note, photoId, at, at],
        );
      });
      return id;
    },

    /**
     * 直す：日付・一言・写真。photo は undefined なら変えない、null なら外す、あれば入れ替える。
     * 外した・入れ替えた前の写真の情報は消し（論理削除）、この端末のファイルの場所を返す（呼ぶ側がファイルを消す）
     */
    async update(id: string, input: { happenedOn: string; note: string | null; photo?: PhotoInput | null }): Promise<string[]> {
      const at = deps.now().toISOString();
      const removed: string[] = [];
      await db.withTransactionAsync(async () => {
        const cur = await db.getFirstAsync<{ happened_on: string; note: string | null; photo_id: string | null }>(
          'SELECT happened_on, note, photo_id FROM realized_moments WHERE id = ? AND deleted_at IS NULL', [id]);
        if (!cur) throw new Error('叶った瞬間がありません');
        let photoId = cur.photo_id;
        if (input.photo !== undefined) {
          if (cur.photo_id) removed.push(...(await dropPhoto(cur.photo_id, at)));
          photoId = input.photo ? await insertPhoto(input.photo, at) : null;
        }
        if (cur.happened_on === input.happenedOn && (cur.note ?? null) === input.note && photoId === cur.photo_id) return;
        await db.runAsync('UPDATE realized_moments SET happened_on = ?, note = ?, photo_id = ?, updated_at = ? WHERE id = ?',
          [input.happenedOn, input.note, photoId, at, id]);
      });
      return removed;
    },

    /** 消す（論理削除。写真の情報も）。この端末のファイルの場所を返す（呼ぶ側がファイルを消す） */
    async remove(id: string): Promise<string[]> {
      const at = deps.now().toISOString();
      const removed: string[] = [];
      await db.withTransactionAsync(async () => {
        const cur = await db.getFirstAsync<{ photo_id: string | null }>('SELECT photo_id FROM realized_moments WHERE id = ? AND deleted_at IS NULL', [id]);
        if (!cur) return;
        await db.runAsync('UPDATE realized_moments SET deleted_at = ?, updated_at = ? WHERE id = ?', [at, at, id]);
        if (cur.photo_id) removed.push(...(await dropPhoto(cur.photo_id, at)));
      });
      return removed;
    },
  };

  async function insertPhoto(photo: PhotoInput, at: string): Promise<string> {
    const photoId = deps.newId();
    await db.runAsync(`INSERT INTO photos (id, width, height, storage, object_key, local_uri, created_at, updated_at) VALUES (?, ?, ?, 'device', NULL, ?, ?, ?)`,
      [photoId, Math.max(1, Math.round(photo.width)), Math.max(1, Math.round(photo.height)), photo.uri, at, at]);
    return photoId;
  }

  /** 写真の情報を消し（論理削除）、この端末のファイルの場所を返す */
  async function dropPhoto(photoId: string, at: string): Promise<string[]> {
    const p = await db.getFirstAsync<{ local_uri: string | null }>('SELECT local_uri FROM photos WHERE id = ?', [photoId]);
    await db.runAsync('UPDATE photos SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', [at, at, photoId]);
    return p?.local_uri ? [p.local_uri] : [];
  }

  return serializeWrites(db, repo, ['add', 'update', 'remove']);
}

export type RealizedRepository = ReturnType<typeof realizedRepository>;
