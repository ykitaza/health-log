// 見た目の種類（HUD・クラシック・スタジアム）。theme/appearance.ts（ネイティブ）と theme/appearance.web.ts が共有する。何も import しない

/** 'hud' は今の見た目（初期値）、'classic' は飾りの少ない見た目、'stadium' は明るい地に紫と墨のブロックの見た目（#324） */
export type Look = 'hud' | 'classic' | 'stadium';

/** 選べる見た目（設定の並び順。サーバーの検証 sync_entities の APPEARANCE_LOOKS と同じ値） */
export const LOOKS: readonly Look[] = ['hud', 'classic', 'stadium'];

/** 知っている見た目の値か（同期で届いた値を端末の写しに書くかどうか） */
export const isLook = (v: unknown): v is Look => typeof v === 'string' && (LOOKS as readonly string[]).includes(v);

/** 端末に覚える場所の名前（ネイティブは同期しない sync_meta の key、web は localStorage の key） */
export const LOOK_KEY = 'appearance.look';

/** 知っている値（classic・stadium）以外（覚えていない・壊れた値・ほかの版が書いた値）は 'hud' */
export const parseLook = (v: unknown): Look => (isLook(v) ? v : 'hud');
