/**
 * vision-nudge の config plugin（app.json の plugins に "./modules/vision-nudge/app.plugin.js" で足す）。
 *
 * サービス・Activity・<queries>・SYSTEM_ALERT_WINDOW は、モジュールの AndroidManifest.xml に書いてあり、
 * ビルドのときにアプリの manifest にまとめられる（kotoba-tts と同じ）。この plugin がするのは次の3つだけ：
 * - SYSTEM_ALERT_WINDOW を android.blockedPermissions に入れていたら止める（入れると tools:node="remove" で
 *   まとめた manifest から消え、今日のひとつを他のアプリの上に出せなくなる）
 * - options.watchMinutes があれば、「20分見たら1回」の分を meta-data に書く（開発用の APK で 1 にして確かめる）
 * - 共有で画像を受け取る（「共有」→「ひのめ」）。今ある MainActivity に、ACTION_SEND・image/* の intent-filter を1つだけ足す
 *   （新しく exported な Activity は作らない。複数枚の SEND_MULTIPLE や、ほかの種類は受けない）
 */
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

const OVERLAY = 'android.permission.SYSTEM_ALERT_WINDOW';
const WATCH_MINUTES = 'expo.modules.visionnudge.WATCH_MINUTES';
const SEND = 'android.intent.action.SEND';

/** 画像の共有を受ける intent-filter（1つだけ。すでにあれば足さない） */
function addShareFilter(manifest) {
  const main = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);
  const filters = main['intent-filter'] ?? [];
  const has = filters.some((f) => (f.action ?? []).some((a) => a.$['android:name'] === SEND));
  if (!has) {
    filters.push({
      action: [{ $: { 'android:name': SEND } }],
      category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
      data: [{ $: { 'android:mimeType': 'image/*' } }],
    });
  }
  main['intent-filter'] = filters;
  return manifest;
}

function withVisionNudge(config, options = {}) {
  const blocked = (config.android && config.android.blockedPermissions) || [];
  if (blocked.includes(OVERLAY) || blocked.includes('SYSTEM_ALERT_WINDOW')) {
    throw new Error(
      'vision-nudge: android.blockedPermissions から SYSTEM_ALERT_WINDOW を外してください（今日のひとつを他のアプリの上に出すのに使います）',
    );
  }
  const minutes = options.watchMinutes;
  if (minutes !== undefined && (!Number.isInteger(minutes) || minutes < 1 || minutes > 240)) {
    throw new Error('vision-nudge: watchMinutes は 1〜240 の整数にしてください');
  }
  return withAndroidManifest(config, (c) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
    if (minutes === undefined) {
      AndroidConfig.Manifest.removeMetaDataItemFromMainApplication(app, WATCH_MINUTES);
    } else {
      AndroidConfig.Manifest.addMetaDataItemToMainApplication(app, WATCH_MINUTES, String(minutes));
    }
    addShareFilter(c.modResults);
    return c;
  });
}

module.exports = withVisionNudge;
module.exports.addShareFilter = addShareFilter;
