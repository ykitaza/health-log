"""KARADA（食事・筋トレ・レポート）のツールの登録。副作用のない関数だけを置く。

3つのアプリをまとめた MCP（services/hub）が、ここからツールを登録する（KARADA だけの MCP は、まとめた MCP に移って消した）。
サーバー（MCPServer）・認証・logout・設定の読み込みは、まとめた MCP の組み立て（services/hub）が持つ。
"""

from datetime import date, datetime
from typing import Callable

from mcp.server.mcpserver import MCPServer

from composition.adapters import BodyRecordWeights, EngineAppSyncStatus, TrainingPhasePeriods, WorkoutTrainingDays
from composition.body_data import SyncedBodyData
from connector.app_links import make_app_link
from connector.period_overview import register_overview_tools
from meals.application.goals import GoalService
from meals.application.meals import MealService
from meals.application.summaries import SummaryService
from meals.application.templates import TemplateService
from meals.application.weights import WeightService
from meals.infrastructure import sync_repositories as synced
from meals.infrastructure.subject_as_eater_id import SubjectAsEaterId
from meals.presentation import mcp_server as meal_tools
from reports.main import create_service as create_report_service
from reports.presentation import mcp_tools as report_tools
from sync.engine import SyncEngine
from training.main import create_commands, create_queries
from training.presentation import mcp_tools as training_tools

# 接続（HTTP）のところで必須にする scope は、食事の2つだけ（今のコネクタのトークンのまま使えるように）。
# 筋トレの scope は、筋トレのツールが1つずつ確かめる。
# RFC 9728 の scopes_supported には4つとも並べる。クライアントはこれを見て scope を求めるので、
# つなぎ直すと筋トレの scope も同意画面に出る
REQUIRED_SCOPES = [meal_tools.READ_SCOPE, meal_tools.WRITE_SCOPE]
SUPPORTED_SCOPES = REQUIRED_SCOPES + [training_tools.READ_SCOPE, training_tools.WRITE_SCOPE]

INSTRUCTIONS = f"""食事と筋トレを記録するサーバー。食事のツールと筋トレのツールがある。
結果の last_app_sync_at は、スマホのアプリ（KARADA）から最後に同期で受け付けた時刻（日本時間）。null ならまだアプリから同期していない。
アプリで記録した分は、同期するまでここに見えない。記録が足りないように見えるとき（とくに last_app_sync_at より後にアプリで記録したと言われたとき）は、
アプリを開いて同期してもらうよう伝える。
結果に app_link があれば、返事の最後に、その URL をそのまま使って [KARADA で開く](app_link の URL) のように押せるリンクの形で1つだけ添える
（記録した・読んだ内容に合うアプリの画面へ戻れる。URL を作り変えない）。利用者の依頼文がすでに「KARADA に戻る」などのリンクを頼んでいるときも、リンクは1つにまとめる
（同じ行き先を二重に付けない。依頼文のリンクの文言を使ってよい）。1回の返事に複数のツールを呼んだときは、いちばん内容に合う結果のリンクだけにする。

# 食事
{meal_tools.INSTRUCTIONS}

# 筋トレ
{training_tools.INSTRUCTIONS}

# レポート
{report_tools.INSTRUCTIONS}"""


def register_karada_tools(
    mcp: MCPServer,
    engine: SyncEngine,
    trusted_issuer: str,
    today: Callable[[], date],
    now: Callable[[], datetime],
) -> None:
    """食事・筋トレ・期間の材料・レポートのツールを mcp に登録する（logout は登録しない）。"""
    app_link = make_app_link(trusted_issuer)  # 結果に添える、アプリへ戻るリンク（認可サーバーの /open/…）
    sync_status = EngineAppSyncStatus(engine)
    report_service = create_report_service(engine)
    # 前の週のまとめの次の一歩（アプリのチェックつき）を、週のまとめの材料（weekly_review・period_overview）に足す
    previous_steps = report_tools.PreviousNextSteps(report_service)
    training_queries, training_commands = create_queries(engine), create_commands(engine, now)

    # 食事：食事・いつもの・目標・日の種類は同期の仕組みで読み書きする。体重は筋トレの体組成を、ポートを通して読み書きする
    eaters = SubjectAsEaterId()
    meals, templates = synced.SyncMealRepository(engine), synced.SyncMealTemplateRepository(engine)
    goals, day_types = synced.SyncGoalRepository(engine), synced.SyncDayTypeRepository(engine)
    body_data = SyncedBodyData(engine, training_queries)
    summaries = SummaryService(eaters, meals, goals, day_types, WorkoutTrainingDays(training_queries), sex=body_data,
                               today=today)
    meal_tools.register_meal_tools(mcp, meal_tools.Services(
        meals=MealService(eaters, meals),
        templates=TemplateService(eaters, meals, templates),
        goals=GoalService(eaters, goals, day_types, body_data),
        summaries=summaries,
        weights=WeightService(eaters, BodyRecordWeights(training_commands, training_queries), goals),
    ), today=today, sync_status=sync_status, previous_steps=previous_steps, app_link=app_link)

    training_tools.register_training_tools(
        mcp, training_commands, training_queries, today=today, sync_status=sync_status, app_link=app_link)
    # 期間の材料（レポートを書くため）。筋トレ・食事・からだ・目標をまたぐので、ここでつなぐ
    register_overview_tools(mcp, training_queries, summaries, body_data, sync_status, today, previous_steps, app_link)
    report_tools.register_report_tools(
        mcp, report_service, TrainingPhasePeriods(training_queries, today), app_link)
