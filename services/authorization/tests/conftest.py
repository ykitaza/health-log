"""テストで使う保存先と AWS の偽物。DynamoDB・SSM・Cognito は moto（ほかのサービスのテストと同じ）。"""

import boto3
import pytest
from moto import mock_aws

from infrastructure.stores import DynamoDBStore

TABLE = "authz-state-test"


@pytest.fixture
def dynamodb_store(monkeypatch):
    monkeypatch.setenv("AWS_DEFAULT_REGION", "ap-northeast-1")
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "testing")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "testing")
    with mock_aws():
        boto3.client("dynamodb").create_table(
            TableName=TABLE,
            KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"}],
            AttributeDefinitions=[{"AttributeName": "pk", "AttributeType": "S"}],
            BillingMode="PAY_PER_REQUEST",
        )
        yield DynamoDBStore(TABLE)


@pytest.fixture
def aws(monkeypatch):
    """Lambda の設定（load_lambda_settings）が読む SSM パラメータと Cognito のクライアント。"""
    monkeypatch.setenv("AWS_DEFAULT_REGION", "ap-northeast-1")
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "testing")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "testing")
    with mock_aws():
        pool = boto3.client("cognito-idp").create_user_pool(PoolName="p")["UserPool"]["Id"]
        client_id = boto3.client("cognito-idp").create_user_pool_client(
            UserPoolId=pool, ClientName="authz-api", GenerateSecret=True)["UserPoolClient"]["ClientId"]
        ssm = boto3.client("ssm")
        for name, value in {"/t/client-id": client_id, "/t/authz-url": "https://authz.example/",
                            "/t/hub-url": "https://hub.example/"}.items():
            ssm.put_parameter(Name=name, Value=value, Type="String")
        for key, value in {"COGNITO_CLIENT_ID_PARAM": "/t/client-id", "COGNITO_USER_POOL_ID": pool,
                           "AUTHZ_URL_PARAM": "/t/authz-url", "HUB_URL_PARAM": "/t/hub-url",
                           "SIGNING_KEY_PARAM": "/t/signing-key", "SESSION_SECRET_PARAM": "/t/session",
                           "COGNITO_ISSUER": "https://cognito.example", "STATE_TABLE": "state"}.items():
            monkeypatch.setenv(key, value)
        yield ssm
