import { useEffect } from 'react';
import { useRepos } from '@/hooks/data';
import { onRemoteChange } from '@/lib/sync/events';
import { prefetchProposalPhotos } from './loader';

/**
 * 届いた写真を、同期で受け取ったら（とアプリを開いたとき）先に読んでおく（詳細でシートを開いたときに待たせない）。
 * 画面には何も出さない。読めなくても責めない（詳細のシートで静かに「もう一度」）
 */
export function PhotoProposalPrefetch() {
  const repos = useRepos();
  useEffect(() => {
    const run = () => { void prefetchProposalPhotos(repos).catch(() => {}); };
    run();
    return onRemoteChange(run);
  }, [repos]);
  return null;
}
