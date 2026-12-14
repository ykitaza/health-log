/**
 * なりたい自分の見た目の値（docs/vision-design.md の「色の値」、Figma「気」の v5）。ことばの色には合わせない。
 * 「未来のスナップ」：静かな地と墨。色を持つのは写真と落款だけ（例外：「時間と閉じる」の緑 accent）。
 * 余白は 8 の倍数、左右 20、ボタンは高さ 48・角丸 10、写真は 4:3・白フチ 8
 */
export const colors = {
  /** 地 */
  paper: '#F7F6F2',
  /** 入力欄・シート・プリントのフチ */
  surface: '#FFFFFF',
  /** 文字、主ボタンの地、選んだチップの地 */
  ink: '#1E1E1B',
  /** 補足の文字（地の上で約 5.4:1） */
  sub: '#66655F',
  /** 罫線（区切りの飾りだけ。枠には border） */
  line: '#E6E3DC',
  /** 入力欄・副ボタンの枠（地の上で約 3.3:1、白の上で約 3.5:1） */
  border: '#8C887F',
  /** 朱。落款だけに使う（ほかに使わない） */
  seal: '#C4432D',
  /**
   * 緑。「時間と閉じる」（#36・v8）の、閉じた日の輪と数・開かなかった日の塗り・閉じた瞬間の大きな輪・今日のひとつの「閉じる」ボタンだけに使う。
   * トグルなど、閉じた・開かなかったの意味のないものには使わない（白の上で約 5.05:1、地の上で約 4.67:1）
   */
  accent: '#2E7D4F',
  /** 墨の上の文字・落款の字 */
  onInk: '#FFFFFF',
  /** 暗幕 */
  scrim: 'rgba(20, 20, 18, 0.40)',
  /** 写真なしのプリントの地（分野ごと。とても淡く） */
  catWork: '#E9EDF0',
  catFamily: '#F2EADF',
  catFriends: '#ECEFE4',
  catSolo: '#EDEAF1',
  catOther: '#EFEDE7',
} as const;

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32, xxxl: 48 } as const;
/** 画面の左右の余白 */
export const GUTTER = 20;
export const radius = { print: 4, button: 10, seal: 2, sheet: 16, pill: 999 } as const;
/** 押せるものの最小の大きさ */
export const TOUCH = 48;

/**
 * 文字（expo-font で入れる。app/_layout.tsx）。UI は Noto Sans JP、本人の言葉は Klee One、落款の「叶」は Shippori Mincho B1。
 * どれも SIL Open Font License 1.1。読むのはここにあるウェイトだけ
 */
export const fonts = {
  sans: 'NotoSansJP_400Regular',
  sansMedium: 'NotoSansJP_500Medium',
  sansBold: 'NotoSansJP_700Bold',
  hand: 'KleeOne_400Regular',
  handBold: 'KleeOne_600SemiBold',
  seal: 'ShipporiMinchoB1_800ExtraBold',
} as const;

/** 文字の大きさ（v5 の仕様） */
export const type = {
  title: { fontFamily: fonts.sansBold, fontSize: 22, lineHeight: 32 },
  section: { fontFamily: fonts.sansMedium, fontSize: 13, lineHeight: 20, color: colors.sub },
  body: { fontFamily: fonts.sans, fontSize: 15, lineHeight: 24 },
  bodyM: { fontFamily: fonts.sansMedium, fontSize: 15, lineHeight: 24 },
  note: { fontFamily: fonts.sans, fontSize: 13, lineHeight: 20 },
  small: { fontFamily: fonts.sans, fontSize: 12, lineHeight: 18 },
  /** 一覧の場面の文 */
  handList: { fontFamily: fonts.hand, fontSize: 17, lineHeight: 28 },
  /** 詳細の場面の文 */
  handDetail: { fontFamily: fonts.hand, fontSize: 22, lineHeight: 34 },
  /** なぜ・一歩の文・叶った瞬間の一言 */
  hand: { fontFamily: fonts.hand, fontSize: 15, lineHeight: 26 },
  /** 写真なしのプリントの短い名前 */
  handName: { fontFamily: fonts.handBold, fontSize: 20, lineHeight: 30 },
} as const;

/** 写真なしのプリントの地 */
export const CATEGORY_TINT: Record<'work' | 'family' | 'friends' | 'solo' | 'other', string> = {
  work: colors.catWork, family: colors.catFamily, friends: colors.catFriends, solo: colors.catSolo, other: colors.catOther,
};

/** 画面の出入り（深い画面は右から、シートは下から、0.25秒。動きを減らす設定ではフェード） */
export const motion = { duration: 250, reducedFade: 150, sealScaleFrom: 1.25, sealTilt: -6 } as const;
