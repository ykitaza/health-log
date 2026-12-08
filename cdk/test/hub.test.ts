import * as fs from 'fs';
import * as path from 'path';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { newApp } from './app';
import { HubStack } from '../lib/hub-stack';

// Lambda のコードは build-lambda.sh が作る。CI ではテストのために作らないので、空のフォルダで代える
fs.mkdirSync(path.join(__dirname, '..', 'build', 'hub'), { recursive: true });

const ACCOUNT = '123456789012';
const REGION = 'ap-northeast-1';
const stack = new HubStack(newApp(), 'CognitoStudyHub', { env: { account: ACCOUNT, region: REGION } });
const template = Template.fromStack(stack);
const json = template.toJSON();

const fn = () => {
  const entry = Object.entries(json.Resources).find(
    ([id, r]: [string, any]) => r.Type === 'AWS::Lambda::Function' && id.startsWith('HubMcpFunction'));
  expect(entry).toBeDefined();
  return entry![1] as any;
};
const statements = () => Object.entries(json.Resources)
  .filter(([id, r]: [string, any]) => r.Type === 'AWS::IAM::Policy' && id.startsWith('HubMcpFunctionServiceRoleDefaultPolicy'))
  .flatMap(([, r]: [string, any]) => r.Properties.PolicyDocument.Statement);
const actionsOf = (s: any) => [].concat(s.Action);
// SSM パラメータ（テーブル名・認可API の URL）は CloudFormation のパラメータになる。既定の値（パラメータの名前）から論理 ID を引く
const paramRef = (name: string) => {
  const entry = Object.entries(json.Parameters ?? {}).find(([, p]: [string, any]) => p.Default === name);
  expect(entry).toBeDefined();
  return { Ref: entry![0] };
};

describe('まとめた MCP（HubMcpFunction）', () => {
  test('テーブルは持たない（3つのスタックのテーブルを使う）', () => {
    template.resourceCountIs('AWS::DynamoDB::GlobalTable', 0);
    template.resourceCountIs('AWS::DynamoDB::Table', 0);
  });

  test('Lambda Web Adapter で uvicorn を動かし、3つのテーブルと認可API と自分の URL を環境変数で渡す', () => {
    const props = fn().Properties;
    expect(props.Handler).toBe('run.sh');
    expect(props.Architectures).toEqual(['arm64']);
    expect(props.Runtime).toBe('python3.12');
    expect(props.Timeout).toBe(15);
    const env = props.Environment.Variables;
    expect(env.MCP_URL_PARAM).toBe('/cognito-study/hub/url');
    expect(env.AUTHZ_ISSUER).toEqual(paramRef('/cognito-study/authorization/url'));
    expect(env.MEALS_TABLE).toEqual(paramRef('/cognito-study-monitoring/MealsTable/table-name'));
    expect(env.WORDS_TABLE).toEqual(paramRef('/cognito-study-monitoring/WordsTable/table-name'));
    expect(env.VISION_TABLE).toEqual(paramRef('/cognito-study-monitoring/VisionTable/table-name'));
  });

  test('DynamoDB は3つのテーブル（と LSI）の、それぞれの MCP と同じ4つの操作だけ（消す・書き換える・全体を読むはない）', () => {
    const dynamo = statements().filter((s) => actionsOf(s).some((a: string) => a.startsWith('dynamodb:')));
    expect(dynamo).toHaveLength(1);
    expect(actionsOf(dynamo[0]).sort()).toEqual(
      ['dynamodb:BatchGetItem', 'dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:Query']);
    const resources = JSON.stringify(dynamo[0].Resource);
    for (const t of ['MealsTable', 'WordsTable', 'VisionTable']) {
      const ref = paramRef(`/cognito-study-monitoring/${t}/table-name`).Ref;
      expect(resources.match(new RegExp(`"Ref":"${ref}"`, 'g'))).toHaveLength(2); // テーブルと /index/*
    }
    expect(dynamo[0].Resource).toHaveLength(6);
    expect(resources).not.toContain('table/*');
  });

  test('SSM は自分の URL を読むだけ', () => {
    const ssm = statements().filter((s) => actionsOf(s).some((a: string) => a.startsWith('ssm:')));
    expect(ssm).toHaveLength(1);
    expect(actionsOf(ssm[0])).toEqual(['ssm:GetParameter']);
    expect(JSON.stringify(ssm[0].Resource)).toContain(':parameter/cognito-study/hub/url');
  });

  test('ほかの権限は持たない（ログの書き込みは AWS の管理ポリシー）', () => {
    expect(statements()).toHaveLength(2);
  });

  test('HTTP API のステージは流量の制限（1秒1回・瞬間5回）とアクセスログ（30日）付き', () => {
    template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
      StageName: '$default', AutoDeploy: true,
      DefaultRouteSettings: { ThrottlingRateLimit: 1, ThrottlingBurstLimit: 5 },
      AccessLogSettings: Match.objectLike({ Format: Match.stringLikeRegexp('"status":"\\$context.status"') }),
    });
    template.hasResourceProperties('AWS::Logs::LogGroup', Match.objectLike({ RetentionInDays: 30 }));
  });

  test('Lambda のログは90日', () => {
    template.hasResourceProperties('AWS::Logs::LogGroup', Match.objectLike({ RetentionInDays: 90 }));
  });

  test('自分の URL と、監視が読むアクセスログ・関数名を SSM に置く', () => {
    for (const name of ['/cognito-study/hub/url', '/cognito-study-monitoring/HubMcpApi/access-log-group',
      '/cognito-study-monitoring/HubMcpFunction/function-name']) {
      template.hasResourceProperties('AWS::SSM::Parameter', Match.objectLike({ Name: name }));
    }
    expect(stack.accessLogGroupParams).toEqual({ HubMcpApi: '/cognito-study-monitoring/HubMcpApi/access-log-group' });
  });

  test('コネクタの URL を出力する', () => {
    template.hasOutput('HubMcpServerUrl', Match.anyValue());
  });
});
