import { randomUUID } from 'expo-crypto';
import { aspirationsRepository } from './repositories/aspirations';
import { localRepository } from './repositories/local';
import { nudgeRepository } from './repositories/nudge';
import { photoProposalsRepository } from './repositories/photoProposals';
import { realizedRepository } from './repositories/realized';
import { versionsRepository } from './repositories/versions';
import { serializeWrites } from './serial';
import type { Db, Deps } from './types';

/** 時刻と ID の作り方（テストでは test-utils/nodeDb の testDeps で固定する） */
export const defaultDeps: Deps = { now: () => new Date(), newId: () => randomUUID() };

export function createRepositories(db: Db, deps: Deps = defaultDeps) {
  return {
    aspirations: aspirationsRepository(db, deps),
    nudge: nudgeRepository(db, deps),
    versions: serializeWrites(db, versionsRepository(db, deps.now, deps.newId), ['decide']),
    realized: realizedRepository(db, deps),
    photoProposals: serializeWrites(db, photoProposalsRepository(db, deps), ['setLocal', 'decide']),
    local: localRepository(db),
  };
}

export type Repositories = ReturnType<typeof createRepositories>;
export { migrate } from './migrations';
export type { Db } from './types';

/** 端末の DB のファイルの名前（KARADA の torelog.db・ことばの kotoba.db とは別のアプリなのでぶつからないが、分けておく） */
export const DB_NAME = 'vision.db';
