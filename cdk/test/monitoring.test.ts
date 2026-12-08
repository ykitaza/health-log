import * as fs from 'fs';
import * as path from 'path';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { newApp } from './app';
import { HubStack } from '../lib/hub-stack';
import { InfraStack } from '../lib/infra-stack';
import { VisionStack } from '../lib/vision-stack';
import { WordsStack } from '../lib/words-stack';
import { COGNITO_CHANGE_PATTERN, MonitoringGlobalStack, MonitoringStack, OWN_STACK_NAMES } from '../lib/monitoring-stack';

// InfraStack は Lambda のビルド（build-lambda.sh）が要るので、ここでは SSM パラメータの名前だけを渡す
const env = { account: '123456789012', region: 'ap-northeast-1' };
const accessLogGroupParams = {
  AuthzApi: '/cognito-study-monitoring/AuthzApi/access-log-group',
  AppApi: '/cognito-study-monitoring/AppApi/access-log-group',
};
const writesTableParam = '/cognito-study-monitoring/MealsTable/table-name';
const appApiLogGroupParam = '/cognito-study-monitoring/AppApiFunction/log-group';

const synth = () => {
  const app = newApp();
  const stack = new MonitoringStack(app, 'Monitoring', {
    env, accessLogGroupParams, writesTableParam, appApiLogGroupParam, tokenEndpointApi: 'AuthzApi',
  });
  return { stack, template: Template.fromStack(stack) };
};

describe('アラーム', () => {
  const { template } = synth();

  test('アラームは9個', () => {
    template.resourceCountIs('AWS::CloudWatch::Alarm', 9);
  });

  test.each([
    ['Requests', 300, 3600],
    ['ClientErrors', 50, 3600],
    ['ServerErrors', 3, 3600],
    ['Throttled', 10, 3600],
    ['TokenFailures', 10, 3600],
    ['SuspiciousConsoleLogins', 1, 300],
    ['BulkDeletes', 1, 3600],
  ])('%s：%d 件以上で通知する', (metricName, threshold, period) => {
    template.hasResourceProperties('AWS::CloudWatch::Alarm', {
      Namespace: 'CognitoStudy/Monitoring', MetricName: metricName, Statistic: 'Sum', Period: period,
      Threshold: threshold, EvaluationPeriods: 1, ComparisonOperator: 'GreaterThanOrEqualToThreshold',
    });
  });

  const alarmProps = () => Object.values(template.findResources('AWS::CloudWatch::Alarm')).map((a) => a.Properties);

  test('メトリクスの計算のアラームはない（式の中のメトリクスごとに料金がかかるため）', () => {
    expect(alarmProps().filter((a) => a.Metrics !== undefined)).toHaveLength(0);
  });

  test('Lambda のエラーは、ディメンションのない AWS/Lambda の Errors（東京のすべての関数の合計）で、1時間に3件以上', () => {
    const a = alarmProps().find((x) => x.Namespace === 'AWS/Lambda');
    expect(a).toMatchObject({
      MetricName: 'Errors', Statistic: 'Sum', Period: 3600, Threshold: 3, EvaluationPeriods: 1,
      ComparisonOperator: 'GreaterThanOrEqualToThreshold',
    });
    expect(a.Dimensions).toBeUndefined();
  });

  test('DynamoDB の書き込みは、MealsTable の ConsumedWriteCapacityUnits で、1時間に3,000以上', () => {
    const a = alarmProps().find((x) => x.Namespace === 'AWS/DynamoDB');
    expect(a).toMatchObject({
      MetricName: 'ConsumedWriteCapacityUnits', Statistic: 'Sum', Period: 3600, Threshold: 3000, EvaluationPeriods: 1,
      ComparisonOperator: 'GreaterThanOrEqualToThreshold',
    });
    // テーブル名は SSM パラメータから読む（CloudFormation のパラメータ）
    expect(a.Dimensions).toEqual([{ Name: 'TableName', Value: { Ref: expect.any(String) } }]);
    template.hasParameter('*', { Type: 'AWS::SSM::Parameter::Value<String>', Default: writesTableParam });
  });

  test('delete の多い送信は、アプリ用の API の Lambda のログから数える', () => {
    const filters = Object.values(template.findResources('AWS::Logs::MetricFilter'))
      .filter((f) => f.Properties.MetricTransformations[0].MetricName === 'BulkDeletes');
    expect(filters).toHaveLength(1);
    expect(filters[0].Properties.FilterPattern).toBe('"bulk_delete deletes="');
    template.hasParameter('*', { Type: 'AWS::SSM::Parameter::Value<String>', Default: appApiLogGroupParam });
  });

  test('アラームのメトリクスは9個（us-east-1 の請求のアラームと合わせて、無料枠の10個に収まる）', () => {
    const count = Object.values(template.findResources('AWS::CloudWatch::Alarm')).reduce((n, a) => n
      + (a.Properties.Metrics ? a.Properties.Metrics.filter((m: any) => m.MetricStat).length : 1), 0);
    expect(count).toBe(9);
  });

  test('どのアラームも、欠けたデータを異常にせず、SNS に送る', () => {
    const alarms = Object.values(template.findResources('AWS::CloudWatch::Alarm'));
    for (const a of alarms) {
      expect(a.Properties.TreatMissingData).toBe('notBreaching');
      expect(a.Properties.AlarmActions).toHaveLength(1);
      expect(a.Properties.AlarmActions[0].Ref).toMatch(/^AlertTopic/);
    }
  });

  test('カスタムメトリクスは無料枠（10個）に収まる7個', () => {
    const names = new Set(Object.values(template.findResources('AWS::Logs::MetricFilter'))
      .map((f) => f.Properties.MetricTransformations[0].MetricName));
    expect([...names].sort()).toEqual(
      ['BulkDeletes', 'ClientErrors', 'Requests', 'ServerErrors', 'SuspiciousConsoleLogins', 'Throttled', 'TokenFailures']);
    // ディメンションを付けない（API ごとに別のメトリクスにしない）
    for (const f of Object.values(template.findResources('AWS::Logs::MetricFilter'))) {
      expect(f.Properties.MetricTransformations[0].Dimensions).toBeUndefined();
    }
  });

  test('/token の失敗は、認可API のアクセスログだけで数える', () => {
    const tokenFilters = Object.values(template.findResources('AWS::Logs::MetricFilter'))
      .filter((f) => f.Properties.MetricTransformations[0].MetricName === 'TokenFailures');
    expect(tokenFilters).toHaveLength(1);
    expect(tokenFilters[0].Properties.FilterPattern).toBe('{ ($.path = "/token") && ($.status = "4*") }');
    expect(JSON.stringify(tokenFilters[0].Properties.LogGroupName)).toContain('AuthzApi');
  });

  test('アクセスログのロググループ名は SSM パラメータから読む（Export を使わない）', () => {
    template.hasParameter('*', {
      Type: 'AWS::SSM::Parameter::Value<String>', Default: accessLogGroupParams.AppApi,
    });
    expect(JSON.stringify(template.toJSON())).not.toContain('Fn::ImportValue');
  });
});

describe('SNS のトピック', () => {
  const { template } = synth();

  test('暗号化しない（aws/sns では CloudWatch と EventBridge が発行できない）', () => {
    template.hasResourceProperties('AWS::SNS::Topic', { KmsMasterKeyId: Match.absent() });
  });

  test('TLS 以外の発行を拒否し、このアカウントのアラームとルールだけに発行を許す', () => {
    template.hasResourceProperties('AWS::SNS::TopicPolicy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Effect: 'Deny', Principal: '*', Action: 'sns:Publish',
            Condition: { Bool: { 'aws:SecureTransport': 'false' } },
          }),
          Match.objectLike({
            Effect: 'Allow', Principal: { Service: 'cloudwatch.amazonaws.com' }, Action: 'sns:Publish',
            Condition: {
              StringEquals: { 'aws:SourceAccount': env.account },
              ArnLike: { 'aws:SourceArn': `arn:aws:cloudwatch:${env.region}:${env.account}:alarm:*` },
            },
          }),
          Match.objectLike({
            Effect: 'Allow', Principal: { Service: 'events.amazonaws.com' }, Action: 'sns:Publish',
            Condition: {
              StringEquals: { 'aws:SourceAccount': env.account },
              ArnLike: { 'aws:SourceArn': `arn:aws:events:${env.region}:${env.account}:rule/*` },
            },
          }),
        ]),
      },
    });
  });

  test('条件なしの許可を持たない', () => {
    const policy = Object.values(template.findResources('AWS::SNS::TopicPolicy'))[0];
    for (const s of policy.Properties.PolicyDocument.Statement) {
      if (s.Effect === 'Allow') expect(s.Condition).toBeDefined();
    }
  });

  test('メールの購読はコードに書かない', () => {
    template.resourceCountIs('AWS::SNS::Subscription', 0);
  });
});

describe('CloudTrail の証跡', () => {
  const { template } = synth();

  test('S3 のバケット：公開をすべて止め、SSE-S3、バージョニング、古いログを消す', () => {
    template.hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true, BlockPublicPolicy: true, IgnorePublicAcls: true, RestrictPublicBuckets: true,
      },
      BucketEncryption: {
        ServerSideEncryptionConfiguration: [{ ServerSideEncryptionByDefault: { SSEAlgorithm: 'AES256' } }],
      },
      VersioningConfiguration: { Status: 'Enabled' },
      LifecycleConfiguration: {
        Rules: Match.arrayWith([Match.objectLike({ ExpirationInDays: 365, Status: 'Enabled' })]),
      },
    });
  });

  test('スタックを消してもバケットは残す', () => {
    template.hasResource('AWS::S3::Bucket', { DeletionPolicy: 'Retain', UpdateReplacePolicy: 'Retain' });
  });

  test('バケット：TLS を必須にし、この証跡以外からの書き込みを拒否する', () => {
    template.hasResourceProperties('AWS::S3::BucketPolicy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({ Effect: 'Deny', Condition: { Bool: { 'aws:SecureTransport': 'false' } } }),
          Match.objectLike({
            Effect: 'Deny', Principal: { Service: 'cloudtrail.amazonaws.com' }, Action: 's3:PutObject',
            Condition: {
              StringNotEquals: {
                'aws:SourceArn': `arn:aws:cloudtrail:${env.region}:${env.account}:trail/cognito-study-management-events`,
              },
            },
          }),
        ]),
      },
    });
  });

  test('マルチリージョン、グローバルなサービスを含む、ログファイルの検証あり、KMS なし、管理イベントだけ', () => {
    template.resourceCountIs('AWS::CloudTrail::Trail', 1);
    template.hasResourceProperties('AWS::CloudTrail::Trail', {
      IsMultiRegionTrail: true,
      IncludeGlobalServiceEvents: true,
      EnableLogFileValidation: true,
      IsLogging: true,
      KMSKeyId: Match.absent(),
      CloudWatchLogsLogGroupArn: Match.anyValue(),
      EventSelectors: [{ IncludeManagementEvents: true, ReadWriteType: 'All', DataResources: Match.absent() }],
    });
  });

  test('ルートと MFA なしのログインを、証跡のロググループで数える', () => {
    template.hasResourceProperties('AWS::Logs::MetricFilter', {
      LogGroupName: { Ref: Match.stringLikeRegexp('TrailLogGroup') },
      FilterPattern: '{ ($.eventName = "ConsoleLogin") && (($.userIdentity.type = "Root") || ($.additionalEventData.MFAUsed = "No")) }',
    });
  });
});

describe('EventBridge のルール', () => {
  const { template } = synth();
  const notByCdk = {
    $or: [
      { userIdentity: { sessionContext: { sessionIssuer: { userName: [{ 'anything-but': { prefix: 'cdk-hnb659fds-cfn-exec-role-' } }] } } } },
      { userIdentity: { sessionContext: { sessionIssuer: { userName: [{ exists: false }] } } } },
    ],
  };

  test('IAM の変更（CDK のデプロイを除く）', () => {
    template.hasResourceProperties('AWS::Events::Rule', {
      EventPattern: {
        source: ['aws.iam'],
        'detail-type': ['AWS API Call via CloudTrail'],
        detail: Match.objectLike({
          eventName: Match.arrayWith([{ prefix: 'Create' }, { prefix: 'Delete' }, { prefix: 'Put' }, { prefix: 'Attach' }]),
          ...notByCdk,
        }),
      },
      Targets: [Match.objectLike({ Arn: { Ref: Match.stringLikeRegexp('AlertTopic') } })],
    });
  });

  test('Cognito の変更：前方一致、パスキーの API、マネージドログインでのパスキーの登録（CDK のデプロイを除く）', () => {
    template.hasResourceProperties('AWS::Events::Rule', {
      EventPattern: {
        source: ['aws.cognito-idp'],
        'detail-type': ['AWS API Call via CloudTrail', 'AWS Service Event via CloudTrail'],
        detail: {
          eventSource: ['cognito-idp.amazonaws.com'],
          eventName: [
            ...['Admin', 'Create', 'Update', 'Delete', 'Set', 'Add', 'Start', 'Complete'].map((prefix) => ({ prefix })),
            'SignUp', 'ChangePassword', 'ConfirmForgotPassword', 'passkeys_add_POST',
          ],
          ...notByCdk,
        },
      },
    });
  });

  // EventBridge のパターンの一致を、実際の名前で確かめる（前方一致で拾うもの・拾わないもの）
  test.each([
    ['AdminCreateUser', true], ['AdminSetUserPassword', true], ['AdminUserGlobalSignOut', true],
    ['UpdateUserPool', true], ['DeleteUser', true], ['SetUserPoolMfaConfig', true], ['AddCustomAttributes', true],
    ['StartWebAuthnRegistration', true], ['CompleteWebAuthnRegistration', true], ['DeleteWebAuthnCredential', true],
    ['SignUp', true], ['passkeys_add_POST', true],
    ['InitiateAuth', false], ['ListWebAuthnCredentials', false], ['login_POST', false], ['token_POST', false],
  ])('Cognito の %s は通知するか：%s', (eventName, expected) => {
    const names = COGNITO_CHANGE_PATTERN.detail!.eventName as (string | { prefix: string })[];
    const matched = names.some((n) => (typeof n === 'string' ? n === eventName : eventName.startsWith(n.prefix)));
    expect(matched).toBe(expected);
  });

  test('CloudTrail の停止と削除（CDK のデプロイでも通知する）', () => {
    template.hasResourceProperties('AWS::Events::Rule', {
      EventPattern: {
        source: ['aws.cloudtrail'],
        detail: {
          eventSource: ['cloudtrail.amazonaws.com'],
          eventName: Match.arrayWith(['StopLogging', 'DeleteTrail']),
        },
      },
    });
  });

  const topicTargets = [Match.objectLike({ Arn: { Ref: Match.stringLikeRegexp('AlertTopic') } })];

  test('自分のスタック（名前を並べる）以外への CloudFormation の変更。CDK のデプロイの、stackName のない CreateChangeSet は除く', () => {
    expect(OWN_STACK_NAMES).toEqual(
      ['CognitoStudy', 'CognitoStudyWords', 'CognitoStudyVision', 'CognitoStudyHub', 'CognitoStudyMonitoring',
        'CognitoStudyMonitoringGlobal', 'CDKToolkit']);
    template.hasResourceProperties('AWS::Events::Rule', {
      EventPattern: {
        source: ['aws.cloudformation'],
        'detail-type': ['AWS API Call via CloudTrail'],
        detail: {
          eventSource: ['cloudformation.amazonaws.com'],
          eventName: Match.arrayWith([{ prefix: 'Create' }, { prefix: 'Update' }, { prefix: 'Delete' }, { prefix: 'Execute' }]),
          $or: [
            { requestParameters: { stackName: [{ 'anything-but': OWN_STACK_NAMES }] } },
            {
              requestParameters: { stackName: [{ exists: false }] },
              userIdentity: { sessionContext: { sessionIssuer: { userName: [{ 'anything-but': { prefix: 'cdk-hnb659fds-deploy-role-' } }] } } },
            },
            {
              requestParameters: { stackName: [{ exists: false }] },
              userIdentity: { sessionContext: { sessionIssuer: { userName: [{ exists: false }] } } },
            },
          ],
        },
      },
      Targets: topicTargets,
    });
  });

  test('監視の改ざん：アラーム・ルール・SNS・メトリクスフィルターの削除や無効化（CDK のデプロイを除く）', () => {
    template.hasResourceProperties('AWS::Events::Rule', {
      EventPattern: {
        source: ['aws.monitoring', 'aws.events', 'aws.sns', 'aws.logs'],
        'detail-type': ['AWS API Call via CloudTrail'],
        detail: {
          eventSource: ['monitoring.amazonaws.com', 'events.amazonaws.com', 'sns.amazonaws.com', 'logs.amazonaws.com'],
          eventName: ['DeleteAlarms', 'DisableAlarmActions', 'DeleteRule', 'DisableRule', 'RemoveTargets',
            'DeleteTopic', 'Unsubscribe', 'DeleteMetricFilter'],
          ...notByCdk,
        },
      },
      Targets: topicTargets,
    });
  });

  test('データを壊す操作：テーブルとユーザープールの削除、保護を外す変更（CDK のデプロイでも通知する）', () => {
    template.hasResourceProperties('AWS::Events::Rule', {
      EventPattern: {
        source: ['aws.dynamodb', 'aws.cognito-idp'],
        'detail-type': ['AWS API Call via CloudTrail'],
        detail: {
          $or: [
            { eventSource: ['dynamodb.amazonaws.com'], eventName: ['DeleteTable'] },
            { eventSource: ['dynamodb.amazonaws.com'], eventName: ['UpdateTable'], requestParameters: { deletionProtectionEnabled: [false] } },
            { eventSource: ['dynamodb.amazonaws.com'], eventName: ['UpdateContinuousBackups'],
              requestParameters: { pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: [false] } } },
            { eventSource: ['cognito-idp.amazonaws.com'], eventName: ['DeleteUserPool'] },
            { eventSource: ['cognito-idp.amazonaws.com'], eventName: ['UpdateUserPool'], requestParameters: { deletionProtection: ['INACTIVE'] } },
          ],
        },
      },
      Targets: topicTargets,
    });
  });

  test('東京の EventBridge のルールは6個', () => {
    template.resourceCountIs('AWS::Events::Rule', 6);
  });

  test('us-east-1 の IAM の変更を、東京の既定のイベントバスに転送する', () => {
    const app = newApp();
    const global = new MonitoringGlobalStack(app, 'Global', {
      env: { account: env.account, region: 'us-east-1' }, targetRegion: 'ap-northeast-1',
    });
    const t = Template.fromStack(global);
    const tokyoBus = `arn:aws:events:ap-northeast-1:${env.account}:event-bus/default`;
    t.hasResourceProperties('AWS::Events::Rule', {
      Name: 'cognito-study-iam-change-forward',
      EventPattern: { source: ['aws.iam'], detail: Match.objectLike(notByCdk) },
      Targets: [Match.objectLike({ Arn: tokyoBus, RoleArn: Match.anyValue() })],
    });
    t.hasResourceProperties('AWS::IAM::Role', {
      AssumeRolePolicyDocument: {
        Statement: [Match.objectLike({
          Principal: { Service: 'events.amazonaws.com' },
          Condition: {
            StringEquals: { 'aws:SourceAccount': env.account },
            ArnEquals: { 'aws:SourceArn': `arn:aws:events:us-east-1:${env.account}:rule/cognito-study-iam-change-forward` },
          },
        })],
      },
    });
    // 転送のロールは、東京の既定のバスに PutEvents できるだけ
    t.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: { Statement: [{ Effect: 'Allow', Action: 'events:PutEvents', Resource: tokyoBus }] },
    });
  });
});

describe('ことば（CognitoStudyWords）を足したとき', () => {
  const words = {
    access: {
      WordsAppApi: '/cognito-study-monitoring/WordsAppApi/access-log-group',
    },
    appLog: '/cognito-study-monitoring/WordsAppApiFunction/log-group',
  };
  const template = Template.fromStack(new MonitoringStack(newApp(), 'Monitoring', {
    env, tokenEndpointApi: 'AuthzApi', appApiLogGroupParam,
    accessLogGroupParams: { ...accessLogGroupParams, ...words.access }, writesTableParam,
    extraAppApiLogGroupParams: { WordsAppApiFunction: words.appLog },
  }));

  test('新しいアラームもアラームのメトリクスも増やさない', () => {
    template.resourceCountIs('AWS::CloudWatch::Alarm', 9);
    const alarms = Object.values(template.findResources('AWS::CloudWatch::Alarm')).map((a) => a.Properties);
    expect(alarms.filter((a) => a.Metrics !== undefined)).toHaveLength(0);
  });

  test('アプリ用の API のアクセスログと、ことばのアプリ用の API の bulk_delete を数える', () => {
    const filters = Object.keys(template.findResources('AWS::Logs::MetricFilter'));
    for (const id of ['WordsAppApiRequestsFilter', 'WordsAppApiServerErrorsFilter', 'WordsAppApiFunctionBulkDeletesFilter']) {
      expect(filters.some((f) => f.startsWith(id))).toBe(true);
    }
    expect(filters.some((f) => f.startsWith('WordsAppApiTokenFailures'))).toBe(false);
    const bulk = Object.values(template.findResources('AWS::Logs::MetricFilter'))
      .filter((f) => f.Properties.MetricTransformations[0].MetricName === 'BulkDeletes');
    expect(bulk).toHaveLength(2);
    template.hasParameter('*', { Type: 'AWS::SSM::Parameter::Value<String>', Default: words.appLog });
  });
});

describe('なりたい自分（CognitoStudyVision）を足したとき', () => {
  const words = {
    WordsAppApi: '/cognito-study-monitoring/WordsAppApi/access-log-group',
  };
  const vision = {
    access: {
      VisionAppApi: '/cognito-study-monitoring/VisionAppApi/access-log-group',
    },
    appLog: '/cognito-study-monitoring/VisionAppApiFunction/log-group',
  };
  const template = Template.fromStack(new MonitoringStack(newApp(), 'Monitoring', {
    env, tokenEndpointApi: 'AuthzApi', appApiLogGroupParam,
    accessLogGroupParams: { ...accessLogGroupParams, ...words, ...vision.access },
    writesTableParam,
    extraAppApiLogGroupParams: {
      WordsAppApiFunction: '/cognito-study-monitoring/WordsAppApiFunction/log-group', VisionAppApiFunction: vision.appLog,
    },
  }));

  test('新しいアラームもアラームのメトリクスも増やさない', () => {
    template.resourceCountIs('AWS::CloudWatch::Alarm', 9);
    const alarms = Object.values(template.findResources('AWS::CloudWatch::Alarm')).map((a) => a.Properties);
    expect(alarms.filter((a) => a.Metrics !== undefined)).toHaveLength(0);
  });

  test('アプリ用の API のアクセスログと、なりたい自分のアプリ用の API の bulk_delete を数える', () => {
    const filters = Object.keys(template.findResources('AWS::Logs::MetricFilter'));
    for (const id of ['VisionAppApiRequestsFilter', 'VisionAppApiServerErrorsFilter', 'VisionAppApiFunctionBulkDeletesFilter']) {
      expect(filters.some((f) => f.startsWith(id))).toBe(true);
    }
    expect(filters.some((f) => f.startsWith('VisionAppApiTokenFailures'))).toBe(false);
    const bulk = Object.values(template.findResources('AWS::Logs::MetricFilter'))
      .filter((f) => f.Properties.MetricTransformations[0].MetricName === 'BulkDeletes');
    expect(bulk).toHaveLength(3);
    template.hasParameter('*', { Type: 'AWS::SSM::Parameter::Value<String>', Default: vision.appLog });
  });
});

describe('3つをまとめた MCP（CognitoStudyHub）を足したとき', () => {
  const hub = { HubMcpApi: '/cognito-study-monitoring/HubMcpApi/access-log-group' };
  const template = Template.fromStack(new MonitoringStack(newApp(), 'Monitoring', {
    env, tokenEndpointApi: 'AuthzApi', appApiLogGroupParam,
    accessLogGroupParams: { ...accessLogGroupParams, ...hub },
    writesTableParam,
  }));

  test('アラームは9個のまま（請求の1個と合わせて無料枠の10個）で、アラームのメトリクスも増やさない', () => {
    template.resourceCountIs('AWS::CloudWatch::Alarm', 9);
    const alarms = Object.values(template.findResources('AWS::CloudWatch::Alarm')).map((a) => a.Properties);
    expect(alarms.filter((a) => a.Metrics !== undefined)).toHaveLength(0);
  });

  test('アクセスログを、ほかの API と同じメトリクス（ディメンションなし）に足し込む', () => {
    const filters = Object.entries(template.findResources('AWS::Logs::MetricFilter'))
      .filter(([id]) => id.startsWith('HubMcpApi'));
    expect(filters.map(([, f]) => f.Properties.MetricTransformations[0].MetricName).sort())
      .toEqual(['ClientErrors', 'Requests', 'ServerErrors', 'Throttled']);
    for (const [, f] of filters) {
      expect(f.Properties.MetricTransformations[0].Dimensions).toBeUndefined();
    }
    template.hasParameter('*', { Type: 'AWS::SSM::Parameter::Value<String>', Default: hub.HubMcpApi });
  });
});

describe('本番のスタックの組み合わせ（bin/infra.ts と同じ）', () => {
  // アプリごとの MCP（MealsApi・WordsMcpApi・VisionMcpApi）を消したあと、監視するアクセスログは5つの API だけ
  for (const dir of ['authorization', 'app_api', 'words', 'vision', 'hub']) {
    fs.mkdirSync(path.join(__dirname, '..', 'build', dir), { recursive: true });
  }
  const app = newApp();
  const infra = new InfraStack(app, 'CognitoStudy', { env });
  const words = new WordsStack(app, 'CognitoStudyWords', { env });
  const vision = new VisionStack(app, 'CognitoStudyVision', { env });
  const hub = new HubStack(app, 'CognitoStudyHub', { env });
  const accessLogGroupParams = {
    ...infra.accessLogGroupParams, ...words.accessLogGroupParams, ...vision.accessLogGroupParams, ...hub.accessLogGroupParams,
  };
  const template = Template.fromStack(new MonitoringStack(app, 'CognitoStudyMonitoring', {
    env, accessLogGroupParams, writesTableParam: infra.tableNameParams.MealsTable,
    appApiLogGroupParam: infra.appApiLogGroupParam, tokenEndpointApi: 'AuthzApi',
    extraAppApiLogGroupParams: {
      WordsAppApiFunction: words.appApiLogGroupParam, VisionAppApiFunction: vision.appApiLogGroupParam,
    },
  }));

  test('アクセスログを数える API は、認可API・3つのアプリ用の API・まとめた MCP の5つ', () => {
    expect(Object.keys(accessLogGroupParams).sort())
      .toEqual(['AppApi', 'AuthzApi', 'HubMcpApi', 'VisionAppApi', 'WordsAppApi']);
  });

  test('アラームは9個（請求の1個と合わせて無料枠の10個）で、どれもメトリクスは1つ', () => {
    template.resourceCountIs('AWS::CloudWatch::Alarm', 9);
    const alarms = Object.values(template.findResources('AWS::CloudWatch::Alarm')).map((a) => a.Properties);
    expect(alarms.filter((a) => a.Metrics !== undefined)).toHaveLength(0);
  });

  test('メトリクスフィルターは、アクセスログ5つに4つずつと /token の失敗、bulk_delete 3つ、怪しいログインの1つ', () => {
    template.resourceCountIs('AWS::Logs::MetricFilter', 5 * 4 + 1 + 3 + 1);
  });
});
