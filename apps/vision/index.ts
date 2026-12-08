/**
 * アプリの入口。expo-router の入口に加えて、今日のひとつ（透過の TodayOneActivity が出す部品 TodayOne）を登録する
 * （modules/vision-nudge。名前は TodayOneActivity.COMPONENT と同じ）
 */
import 'expo-router/entry';

import { AppRegistry } from 'react-native';

import { TodayOneRoot } from './features/todayOne/TodayOneRoot';

AppRegistry.registerComponent('TodayOne', () => TodayOneRoot);
