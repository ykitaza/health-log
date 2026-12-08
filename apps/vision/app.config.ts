import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * app.json を読み、APP_VARIANT=development のときだけ、開発用のアプリ（ひのめ (dev)）に変える（ことばの app.config.ts と同じ作り）。
 * 開発用は本番と並べて入れるので、名前・パッケージ名・scheme を変える。
 *
 * EAS のプロジェクト ID（extra.eas.projectId）と EAS Update の URL（updates.url）は、持ち主が eas init で作ってから app.json に入れる
 * （KARADA・ことばとは別の EAS のプロジェクト。apps/vision/README.md の「EAS」）。入るまでは、eas-build・eas-update のワークフローは vision を飛ばす。
 *
 * 開発用は、今日のひとつの「20分見たら1回」を1分にする（modules/vision-nudge の config plugin。実機で確かめるため）。
 *
 * APP_VARIANT がないとき（preview・production）は、app.json をそのまま返す。
 * 中身が変わると fingerprint の runtimeVersion が変わるため
 */
const VISION_NUDGE_PLUGIN = './modules/vision-nudge/app.plugin.js';

export default ({ config }: ConfigContext): ExpoConfig => {
  if (process.env.APP_VARIANT !== 'development') return config as ExpoConfig;
  return {
    ...config,
    name: 'ひのめ (dev)',
    slug: config.slug ?? 'vision',
    scheme: 'vision-dev',
    android: { ...config.android, package: 'com.ykitaza.vision.dev' },
    plugins: (config.plugins ?? []).map((plugin) =>
      plugin === VISION_NUDGE_PLUGIN ? [VISION_NUDGE_PLUGIN, { watchMinutes: 1 }] : plugin,
    ),
  };
};
