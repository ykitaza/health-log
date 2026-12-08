import type { ImageSourcePropType } from 'react-native';
import type { Example } from './aspirations';

/** 例のプリントの写真（アプリに入れた3枚。クレジットは apps/vision/README.md） */
export const EXAMPLE_PHOTOS: Record<Example['key'], ImageSourcePropType & number> = {
  morning_walk: require('../assets/examples/morning_walk.jpg'),
  reading_book: require('../assets/examples/reading_book.jpg'),
  desk_notes: require('../assets/examples/desk_notes.jpg'),
};
