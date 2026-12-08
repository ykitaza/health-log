import * as path from 'path';
import * as cdk from 'aws-cdk-lib/core';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as apigw from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import { Construct } from 'constructs';
import { AUTHZ_URL_PARAM, HUB_URL_PARAM, MONITORING_PARAM_PREFIX, THROTTLE } from './infra-stack';

// まとめた MCP が読み書きする3つのテーブル（テーブル名の SSM パラメータは、それぞれのスタックが監視のために置いているもの）
export const HUB_TABLES = {
  MEALS_TABLE: `${MONITORING_PARAM_PREFIX}/MealsTable/table-name`, // CognitoStudy（KARADA）
  WORDS_TABLE: `${MONITORING_PARAM_PREFIX}/WordsTable/table-name`, // CognitoStudyWords（ことば）
  VISION_TABLE: `${MONITORING_PARAM_PREFIX}/VisionTable/table-name`, // CognitoStudyVision（ひのめ）
};

// 3つのアプリ（KARADA・ことば・ひのめ）の MCP のツールを1つにまとめた MCP サーバー（services/hub）。
// Claude・ChatGPT に登録するコネクタは、この1つの URL だけ（アプリごとの3つの MCP は、ここに移して消した）。
// CloudFormation のスタックの名前は CognitoStudyHub。テーブルと認可API の URL は SSM パラメータの名前で参照し、スタックをまたぐ Export は作らない
// （テーブルは持たない。3つのスタックのテーブルを、アプリ用の同期の Lambda と同じ操作だけで読み書きする）。
// 認可API は、このスタックが置く /cognito-study/hub/url を名前で読み、ただ1つのトークンの宛先にする
export class HubStack extends cdk.Stack {
  // 監視のスタックが読む、アクセスログのロググループ名・関数名の SSM パラメータの名前（InfraStack と同じ形）
  public readonly accessLogGroupParams: Record<string, string> = {};
  public readonly functionNameParams: Record<string, string> = {};

  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // 共有の資源は、デプロイのときに SSM パラメータから読む（CloudFormation のパラメータになる）
    const authzUrl = ssm.StringParameter.valueForStringParameter(this, AUTHZ_URL_PARAM);
    const tableNames = Object.fromEntries(Object.entries(HUB_TABLES).map(
      ([env, param]) => [env, ssm.StringParameter.valueForStringParameter(this, param)]));

    const webAdapter = lambda.LayerVersion.fromLayerVersionArn(
      this, 'LambdaWebAdapter', `arn:aws:lambda:${this.region}:753240598075:layer:LambdaAdapterLayerArm64:30`);
    const fn = new lambda.Function(this, 'HubMcpFunction', {
      runtime: lambda.Runtime.PYTHON_3_12,
      architecture: lambda.Architecture.ARM_64,
      code: lambda.Code.fromAsset(path.join(__dirname, '..', 'build', 'hub')),
      handler: 'run.sh', // Lambda Web Adapter が uvicorn で hub_main:app を起動する
      layers: [webAdapter],
      // 3つのアプリのコードを読み込むので、ほかの Lambda（512MB）より CPU を多くして、コールドスタートを短くする
      memorySize: 1024,
      timeout: cdk.Duration.seconds(15),
      environment: {
        AWS_LAMBDA_EXEC_WRAPPER: '/opt/bootstrap', AWS_LWA_PORT: '8080',
        AUTHZ_ISSUER: authzUrl, // 信頼関係：信じる認可API（共有）
        MCP_URL_PARAM: HUB_URL_PARAM,
        ...tableNames,
      },
    });
    const api = new apigw.HttpApi(this, 'HubMcpApi', {
      defaultIntegration: new HttpLambdaIntegration('HubMcpApiIntegration', fn),
      createDefaultStage: false, // 流量の制限を付けるため、ステージは自分で作る
    });
    this.loggedStage('HubMcpApi', api, THROTTLE);
    const url = api.apiEndpoint;
    new ssm.StringParameter(this, 'HubUrlParam', { parameterName: HUB_URL_PARAM, stringValue: url });

    // 3つのテーブルに、同期の仕組み（services/sync/sync/store.py）が使う操作だけ。
    // 消す・書き換える（Delete・Update）・全体を読む（Scan）は与えない。TransactWriteItems は中の操作（Put）の権限で許される
    const tableArn = (name: string) => `arn:aws:dynamodb:${this.region}:${this.account}:table/${name}`;
    fn.addToRolePolicy(new iam.PolicyStatement({
      actions: ['dynamodb:GetItem', 'dynamodb:BatchGetItem', 'dynamodb:Query', 'dynamodb:PutItem'],
      resources: Object.values(tableNames).flatMap((name) => [tableArn(name), `${tableArn(name)}/index/*`]),
    }));
    fn.addToRolePolicy(new iam.PolicyStatement({
      actions: ['ssm:GetParameter'],
      resources: [`arn:aws:ssm:${this.region}:${this.account}:parameter${HUB_URL_PARAM}`],
    }));

    // Lambda のログは90日（InfraStack と同じ）。エラーは監視のスタックの LambdaErrorsAlarm（東京のすべての関数の合計）が見る
    (fn.node.findChild('LogGroup').node.defaultChild as logs.CfnLogGroup).retentionInDays = logs.RetentionDays.THREE_MONTHS;
    const fnParam = `${MONITORING_PARAM_PREFIX}/HubMcpFunction/function-name`;
    new ssm.StringParameter(this, 'HubMcpFunctionNameParam', { parameterName: fnParam, stringValue: fn.functionName });
    this.functionNameParams.HubMcpFunction = fnParam;

    // Claude・ChatGPT に登録するカスタムコネクタの URL（1つで3つのアプリ）
    new cdk.CfnOutput(this, 'HubMcpServerUrl', { value: `${url}/mcp` });
  }

  // ステージ（流量の制限）とアクセスログ。ロググループ名は、監視のスタックが読む SSM パラメータにも置く（VisionStack と同じ形）
  private loggedStage(id: string, api: apigw.HttpApi, throttle: apigw.ThrottleSettings) {
    const accessLogs = new logs.LogGroup(this, `${id}AccessLogs`, {
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });
    const accessLogGroupParam = `${MONITORING_PARAM_PREFIX}/${id}/access-log-group`;
    new ssm.StringParameter(this, `${id}AccessLogGroupParam`, {
      parameterName: accessLogGroupParam, stringValue: accessLogs.logGroupName,
    });
    this.accessLogGroupParams[id] = accessLogGroupParam;
    new apigw.HttpStage(this, `${id}DefaultStage`, {
      httpApi: api, stageName: '$default', autoDeploy: true, throttle,
      accessLogSettings: {
        destination: new apigw.LogGroupLogDestination(accessLogs),
        format: apigateway.AccessLogFormat.custom(JSON.stringify({
          requestId: '$context.requestId',
          time: '$context.requestTime',
          sourceIp: '$context.identity.sourceIp',
          userAgent: '$context.identity.userAgent',
          method: '$context.httpMethod',
          path: '$context.path',
          status: '$context.status',
        })),
      },
    });
  }
}
