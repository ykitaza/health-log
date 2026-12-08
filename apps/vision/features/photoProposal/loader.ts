/**
 * 届いた写真の画像を読む順番と、読めたか（アプリを開いているあいだだけ覚える）。
 * 同期で届いたとき（PhotoProposalPrefetch）と、場面の詳細でシートを出すとき（PhotoProposalSheet）に読む。同じ写真を同時に2回は読まない。
 * 読めなかった写真は、本人が「もう一度」を押すまで読み直さない（同期のたびに取りに行かない）
 */
import { useEffect, useState } from 'react';
import type { Repositories } from '@/db';
import type { PhotoProposal } from '@/db/repositories/photoProposals';
import { loadProposalPhoto } from '@/lib/photoDownload';

export type LoadState = 'loading' | 'failed';

const states = new Map<string, LoadState>();
const listeners = new Set<() => void>();
const changed = () => { for (const l of listeners) l(); };

export function loadState(id: string): LoadState | null {
  return states.get(id) ?? null;
}

/** 届いた写真の画像を読み、端末に置く。retry が false なら、前に読めなかったものは読まない */
export async function ensureProposalPhoto(repos: Repositories, p: PhotoProposal, retry = false): Promise<void> {
  if (p.localUri) return;
  const now = states.get(p.id);
  if (now === 'loading' || (now === 'failed' && !retry)) return;
  states.set(p.id, 'loading');
  changed();
  const r = await loadProposalPhoto(p.imageUrl);
  if (r.ok) {
    await repos.photoProposals.setLocal(p.id, r.photo);
    states.delete(p.id);
  } else {
    states.set(p.id, 'failed');
  }
  changed();
}

/** まだ読んでいない届いた写真を、1つずつ読む */
export async function prefetchProposalPhotos(repos: Repositories): Promise<void> {
  for (const p of await repos.photoProposals.needingDownload()) await ensureProposalPhoto(repos, p);
}

/** 読む状態が変わったら描き直す */
export function useLoadState(id: string | null): LoadState | null {
  const [, setTick] = useState(0);
  useEffect(() => {
    const l = () => setTick((n) => n + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  return id ? loadState(id) : null;
}
