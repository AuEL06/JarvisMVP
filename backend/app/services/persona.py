from datetime import datetime
from typing import List

from ..database import get_connection


DEFAULT_DIMENSIONS = [
    {
        "dimension": "活跃时段",
        "score": 80,
        "description": "你倾向于在晚上 20:00-23:00 进入深度工作状态，上午的创造力较低。",
    },
    {
        "dimension": "常用工具",
        "score": 90,
        "description": "高频使用 VS Code、Chrome、微信。对命令行和脚本工具依赖很强。",
    },
    {
        "dimension": "表达风格",
        "score": 65,
        "description": "你的表达直接、信息密度高，倾向于用列表和代码块组织思路。",
    },
    {
        "dimension": "决策模式",
        "score": 70,
        "description": "你喜欢先收集资料再决策，但在熟悉领域会快速尝试。",
    },
    {
        "dimension": "技能领域",
        "score": 85,
        "description": "核心技能集中在软件开发、AI 应用和系统架构设计。",
    },
]


def init_persona():
    with get_connection() as conn:
        for dim in DEFAULT_DIMENSIONS:
            conn.execute(
                """INSERT OR IGNORE INTO persona_dimensions (dimension, score, description, updated_at)
                   VALUES (?, ?, ?, ?)""",
                (dim["dimension"], dim["score"], dim["description"], datetime.now().isoformat()),
            )


def get_persona_dimensions() -> List[dict]:
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT * FROM persona_dimensions ORDER BY id"
        ).fetchall()
        return [dict(row) for row in rows]


def update_persona_dimension(dimension: str, score: int, description: str):
    now = datetime.now().isoformat()
    with get_connection() as conn:
        conn.execute(
            """INSERT INTO persona_dimensions (dimension, score, description, updated_at)
               VALUES (?, ?, ?, ?)
               ON CONFLICT(dimension) DO UPDATE SET
               score=excluded.score, description=excluded.description, updated_at=excluded.updated_at""",
            (dimension, score, description, now),
        )


def build_persona_summary_text() -> str:
    dims = get_persona_dimensions()
    lines = []
    for d in dims:
        lines.append(f"{d['dimension']}（{d['score']}/100）：{d['description']}")
    return "\n".join(lines)
