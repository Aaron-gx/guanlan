"""时间标准化服务（后端唯一时间口径）。

职责（对应《P0 技术设计草案》第三章契约）：
1. 农历 → 公历（含闰月显式处理，无法确认时返回需确认状态，不静默误判）；
2. 真太阳时 = 北京时间 + 经度均时差 + 地球公转均时差（Equation of Time）；
3. 输出时辰支、是否跨日、警告列表、口径版本。

所有体系引擎只吃本服务的输出，前端不排盘。
"""
from __future__ import annotations

import json
import math
from dataclasses import dataclass
from datetime import datetime, timedelta

from lunar_python import Lunar, Solar

from .. import config

# 东八区参考经线 120°E；每差 1° = 4 分钟
_REFERENCE_LONGITUDE = 120.0
_DEGREES_TO_MINUTES = 4.0

ZHI_OF_HOUR: list[tuple[int, int, str]] = [
    # (起始小时, 结束小时, 时支) —— 子时 23:00~00:59 跨两段
    (23, 25, "子"),  # 23:00–次日 0:59
    (1, 3, "丑"),
    (3, 5, "寅"),
    (5, 7, "卯"),
    (7, 9, "辰"),
    (9, 11, "巳"),
    (11, 13, "午"),
    (13, 15, "未"),
    (15, 17, "申"),
    (17, 19, "酉"),
    (19, 21, "戌"),
    (21, 23, "亥"),
]


def _hour_branch(hour: int, minute: int) -> str:
    """由小时分钟得时支（含 23 点起的早子/晚子段归属子时）。"""
    t = hour * 60 + minute
    for start, end, zhi in ZHI_OF_HOUR:
        if start * 60 <= t < end * 60:
            return zhi
    # 0:00–0:59
    return "子"


def _equation_of_time_minutes(dt: datetime) -> float:
    """均时差（分钟）。NOAA 近似公式，精度 ±1 分钟内，对时辰判定足够。"""
    start = datetime(dt.year, 1, 1)
    n = (dt.date() - start.date()).days + 1
    b = 2.0 * math.pi * (n - 81) / 364.0
    return 9.87 * math.sin(2 * b) - 7.53 * math.cos(b) - 1.5 * math.sin(b)


@dataclass
class NormalizeInput:
    calendar_type: str  # solar / lunar
    year: int
    month: int
    day: int
    hour: int
    minute: int = 0
    is_leap_month: bool = False
    timezone: str = "Asia/Shanghai"
    longitude: float | None = None  # 东经度数；None = 不做真太阳时校正
    birth_place: str = ""


def normalize(inp: NormalizeInput) -> dict:
    """原始出生信息 → 标准化时间 JSON（契约见设计草案 3.2）。"""
    warnings: list[str] = []

    # ── 1. 农历转公历 ──────────────────────────────────────
    if inp.calendar_type == "lunar":
        from lunar_python import LunarMonth

        month_arg = -inp.month if inp.is_leap_month else inp.month
        # 闰月存在性校验：LunarMonth.fromYm 对不存在的闰月返回 None
        if inp.is_leap_month and LunarMonth.fromYm(inp.year, month_arg) is None:
            warnings.append(
                f"{inp.year}年不存在闰{inp.month}月，已按普通{inp.month}月计算，请核对输入"
            )
            month_arg = inp.month
        elif not inp.is_leap_month and LunarMonth.fromYm(inp.year, -inp.month) is not None:
            warnings.append(
                f"该年存在闰{inp.month}月，当前按普通{inp.month}月计算；若实际为闰月请勾选确认"
            )
        lunar = Lunar.fromYmdHms(inp.year, month_arg, inp.day, inp.hour, inp.minute, 0)
        solar = lunar.getSolar()
        y, m, d = solar.getYear(), solar.getMonth(), solar.getDay()
    else:
        y, m, d = inp.year, inp.month, inp.day

    input_dt = datetime(y, m, d, inp.hour, inp.minute)

    # ── 2. 真太阳时 ────────────────────────────────────────
    if inp.longitude is not None:
        lon_correction = (inp.longitude - _REFERENCE_LONGITUDE) * _DEGREES_TO_MINUTES
        eot = _equation_of_time_minutes(input_dt)
        correction = lon_correction + eot
        true_dt = input_dt + timedelta(minutes=correction)
    else:
        lon_correction = 0.0
        eot = 0.0
        correction = 0.0
        true_dt = input_dt
        warnings.append("未提供出生地经度，未做真太阳时校正（按北京时间排盘）")

    crossed = true_dt.date() != input_dt.date()

    # ── 3. 边界警告 ────────────────────────────────────────
    if crossed:
        warnings.append(
            f"真太阳时校正后跨日（{input_dt.date()} → {true_dt.date()}），四柱已按校正后日期排"
        )
    if true_dt.hour == 23:
        warnings.append("晚子时（23 时）：不同流派日柱归属有分歧，跃渊按校正后日期的晚子时排")
    if inp.hour == 0 or (inp.hour == 23 and not crossed):
        if inp.hour == 0:
            warnings.append("早子时（0 时）：日柱按当日、时柱按子时排")

    hour_branch = _hour_branch(true_dt.hour, true_dt.minute)

    return {
        "policy_version": config.CALENDAR_POLICY_VERSION,
        "calendar_type": inp.calendar_type,
        "timezone": inp.timezone,
        "longitude": inp.longitude,
        "birth_place": inp.birth_place,
        "input_datetime": input_dt.isoformat(),
        "local_mean_solar_datetime": (input_dt + timedelta(minutes=lon_correction)).isoformat(),
        "true_solar_datetime": true_dt.isoformat(),
        "true_solar_year": true_dt.year,
        "true_solar_month": true_dt.month,
        "true_solar_day": true_dt.day,
        "true_solar_hour": true_dt.hour,
        "true_solar_minute": true_dt.minute,
        "correction_minutes": round(correction, 1),
        "longitude_correction_minutes": round(lon_correction, 1),
        "equation_of_time_minutes": round(eot, 1),
        "hour_branch": hour_branch,
        "crossed_date_boundary": crossed,
        "warnings": warnings,
    }


# ── 城市表 ─────────────────────────────────────────────────

def load_cities() -> list[dict]:
    with open(config.CITIES_FILE, encoding="utf-8") as f:
        return json.load(f)
