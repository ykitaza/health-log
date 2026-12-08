#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib/core';
import { CiCdStack } from '../lib/cicd-stack';
import { HubStack } from '../lib/hub-stack';
import { InfraStack } from '../lib/infra-stack';
import { MonitoringGlobalStack, MonitoringStack } from '../lib/monitoring-stack';
import { VisionStack } from '../lib/vision-stack';
import { WordsStack } from '../lib/words-stack';

// スタックは7つ。アカウントは CLI の認証情報（AWS_PROFILE など）から決まり、リージョンはスタックごとに固定する
const app = new cdk.App();
// Cognito（パスキー、認可API 用とアプリ用のクライアント）、認可API・アプリ用の API の
// API Gateway と Lambda、DynamoDB、SSM パラメータ
const infra = new InfraStack(app, 'CognitoStudy', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'ap-northeast-1' },
});

// ことば（docs/words-design.md）：アプリ用の同期の Lambda、HTTP API 1つ、WordsTable。
// 共有の資源（認可API・Cognito・torelog-app）は SSM パラメータの名前で読む（Export を作らない。CognitoStudy との依存は作らない）
const words = new WordsStack(app, 'CognitoStudyWords', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'ap-northeast-1' },
});

// なりたい自分（docs/vision-design.md）：作りはことばと同じ。アプリ用の同期の Lambda、HTTP API 1つ、VisionTable。
// 共有の資源は SSM パラメータの名前で読む（CognitoStudy・CognitoStudyWords との依存は作らない）
const vision = new VisionStack(app, 'CognitoStudyVision', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'ap-northeast-1' },
});

// 3つのアプリ（KARADA・ことば・ひのめ）のツールを1つにまとめた MCP（ただ1つの MCP）：Lambda と HTTP API。テーブルは持たず、3つのテーブルを読み書きする。
// テーブル名・認可API の URL は SSM パラメータの名前で読む（ほかのスタックとの依存は作らない。3つのスタックのあとにデプロイする）
const hub = new HubStack(app, 'CognitoStudyHub', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'ap-northeast-1' },
});

// 監視（怪しいアクセスや異常を検知して SNS に送る）。CognitoStudy・CognitoStudyWords・CognitoStudyVision・CognitoStudyHub とは SSM パラメータの名前だけでつなぐ
// （Export を作らない）
const monitoring = new MonitoringStack(app, 'CognitoStudyMonitoring', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'ap-northeast-1' },
  accessLogGroupParams: {
    ...infra.accessLogGroupParams, ...words.accessLogGroupParams, ...vision.accessLogGroupParams, ...hub.accessLogGroupParams,
  },
  writesTableParam: infra.tableNameParams.MealsTable,
  appApiLogGroupParam: infra.appApiLogGroupParam,
  extraAppApiLogGroupParams: {
    WordsAppApiFunction: words.appApiLogGroupParam, VisionAppApiFunction: vision.appApiLogGroupParam,
  },
  tokenEndpointApi: 'AuthzApi',
});
monitoring.addStackDependency(infra); // SSM パラメータができてから作る
monitoring.addStackDependency(words);
monitoring.addStackDependency(vision);
monitoring.addStackDependency(hub);
// IAM の操作は us-east-1 にだけ届くので、そこから東京に転送する
const monitoringGlobal = new MonitoringGlobalStack(app, 'CognitoStudyMonitoringGlobal', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'us-east-1' },
  targetRegion: 'ap-northeast-1',
});

// GitHub Actions のデプロイ（.github/workflows/deploy.yml）用の OIDC とロール。このスタックだけは手でデプロイする（docs/cd.md）
new CiCdStack(app, 'CognitoStudyCiCd', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'ap-northeast-1' },
  repository: 'ykitaza/health-log',
  subjectPrefix: 'repo:ykitaza@104138874/health-log@1416443559',
  diffBranch: 'main',
  deployEnvironment: 'aws-prod',
  targetStacks: [infra, words, vision, hub, monitoring, monitoringGlobal],
});
