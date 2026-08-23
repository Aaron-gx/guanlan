"""跃渊八字引擎适配器：标准化时间 → 标准盘面外壳。

契约（对应《P0 技术设计草案》第四章）：
- 引擎只吃 TimeNormalizationService 的输出（真太阳时口径）；
- 盘面外壳记录引擎名/版本/口径版本/schema 版本；
- result.chart 只放确定性计算结果，解读一个字都不进这里。

引擎文件为 vendor 快照（MIT），版本随跃渊仓库 tag 固定，不原地修改。
"""
from __future__ import annotations

from ... import config
from ...services.time_norm import NormalizeInput, normalize as normalize_time
from . import bazi_engine, mingli_rules

ENGINE_NAME = "yueyuan-bazi"
ENGINE_VERSION = "v1.8-vendor"


def paipan_from_raw(raw: dict) -> dict:
    """原始输入 →（标准化）→ 跃渊排盘 → 标准盘面外壳。"""
    normalized = normalize_time(
        NormalizeInput(
            calendar_type=raw.get("calendar_type", "solar"),
            year=int(raw["year"]),
            month=int(raw["month"]),
            day=int(raw["day"]),
            hour=int(raw["hour"]),
            minute=int(raw.get("minute", 0)),
            is_leap_month=bool(raw.get("is_leap_month", False)),
            timezone=raw.get("timezone", "Asia/Shanghai"),
            longitude=raw.get("longitude"),
            birth_place=raw.get("birth_place", ""),
        )
    )

    # 排盘用真太阳时口径；gender: 1=男 0=女（跃渊引擎口径）
    gender = 1 if raw.get("gender") == "male" else 0
    pan = bazi_engine.paipan(
        normalized["true_solar_year"],
        normalized["true_solar_month"],
        normalized["true_solar_day"],
        normalized["true_solar_hour"],
        gender,
        normalized["true_solar_minute"],
    )

    # 旺衰四项与月令定格（确定性规则，同口径入盘）
    wangshuai = mingli_rules.analyze_wangshuai(
        normalized["true_solar_year"],
        normalized["true_solar_month"],
        normalized["true_solar_day"],
        normalized["true_solar_hour"],
        gender,
        normalized["true_solar_minute"],
    )
    ge = mingli_rules.ding_ge(
        normalized["true_solar_year"],
        normalized["true_solar_month"],
        normalized["true_solar_day"],
        normalized["true_solar_hour"],
        gender,
        normalized["true_solar_minute"],
    )
    pan["旺衰四项"] = wangshuai
    pan["月令定格"] = ge

    warnings = list(normalized["warnings"])

    return {
        "system": "bazi",
        "engine_name": ENGINE_NAME,
        "engine_version": ENGINE_VERSION,
        "calendar_policy_version": normalized["policy_version"],
        "chart_schema_version": config.CHART_SCHEMA_VERSION,
        "input_raw": raw,
        "input_normalized": normalized,
        "chart": pan,
        "warnings": warnings,
        "source_refs": [
            {"name": "yueyuan-bazi", "url": "https://github.com/qianye-wuyu/yueyuan-bazi", "license": "MIT"},
            {"name": "lunar-python", "url": "https://github.com/6tail/lunar-python", "license": "MIT"},
        ],
    }
