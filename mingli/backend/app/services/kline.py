# -*- coding: utf-8 -*-
"""人生K线量化引擎（确定性、零随机）。

移植自 life-kline 的本地回退引擎并适配观澜口径：
- 流年干支：lunar-python 立春界（getYearInGanZhiByLiChun），优于原项目的 1984 取模锚点；
- 虚岁口径：age = 年份 − 出生年 + 1；
- 评分：十神/生克/冲合确定性加分表，基准 50，夹取 20~95；
- OHLC：close = score，波动率随 |score−50| 外扩，open 放在 50 另一侧保证涨跌色正确；
- 月度K线：近 12 月 + 未来 24 月共 36 点，月干支取节界精确值；
- 今日评分：干支关系 + 十神四维修正。

评分只代表干支作用的量化研究参考，非吉凶断言。
"""
from __future__ import annotations

from datetime import datetime

from lunar_python import Solar

from ..engines.bazi.bazi_engine import (
    GAN_WUXING,
    ZHI_WUXING,
    gan_gan_sheng_ke,
    sheng_ke,
    zhi_hai,
    zhi_liu_chong,
    zhi_liu_he,
    zhi_wuxing,
    zhi_xing,
)

KLINE_POLICY_VERSION = "kline-v1"

GAN_LIST = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"]
# 天干五合（甲己、乙庚、丙辛、丁壬、戊癸）；甲庚等"天干四冲"本质是同性七杀克，
# 已由十神生克计分（官杀/财星），不重复计分。
GAN_WU_HE = {"甲": "己", "己": "甲", "乙": "庚", "庚": "乙", "丙": "辛", "辛": "丙", "丁": "壬", "壬": "丁", "戊": "癸", "癸": "戊"}

# 十神关系名（流年天干相对日主）
_STEM_REL_NAME = {
    "identical": "比肩帮身", "same_element": "比劫扶身", "output": "食伤泄秀",
    "wealth": "财星当值", "resource": "印星护身", "power": "官杀临身",
}


# ── 干支获取（立春/节界精确口径） ────────────────────────

def ganzhi_at(year: int, month: int, day: int) -> dict:
    """某公历日的年/月/日干支（立春界年、节界月、日界精确）。"""
    lunar = Solar.fromYmd(year, month, day).getLunar()
    return {
        "year": lunar.getYearInGanZhiByLiChun(),
        "month": lunar.getMonthInGanZhiExact(),
        "day": lunar.getDayInGanZhiExact(),
    }


def year_ganzhi(year: int) -> str:
    """某公历年的流年干支（取年中日，避开立春边界）。"""
    return ganzhi_at(year, 6, 1)["year"]


def month_ganzhi(year: int, month: int) -> str:
    """某公历月的流月干支（取月中日，避开节气边界）。"""
    return ganzhi_at(year, month, 15)["month"]


# ── 关系判定 ────────────────────────────────────────

def stem_relation(ri_gan: str, other_gan: str) -> str:
    """流年/流月/流日天干相对日主的十神关系键（纯生克视角）。"""
    if ri_gan == other_gan:
        return "identical"
    rel = gan_gan_sheng_ke(ri_gan, other_gan)  # a=日主 b=对方
    wx_a, wx_b = GAN_WUXING[ri_gan], GAN_WUXING[other_gan]
    if wx_a == wx_b:
        return "same_element"
    if rel == "a生b":
        return "output"      # 我生 → 食伤
    if rel == "b生a":
        return "resource"    # 生我 → 印星
    if rel == "a克b":
        return "wealth"      # 我克 → 财星
    if rel == "b克a":
        return "power"       # 克我 → 官杀
    return "neutral"


# 天干关系 → （总分修正, 依据名）；五合作为附加项单独加分
_STEM_DELTA = {
    "identical": (8, "比肩"), "same_element": (5, "比劫"),
    "output": (10, "食伤"), "wealth": (15, "财星"),
    "resource": (8, "印星"), "power": (-12, "官杀"),
    "neutral": (0, ""),
}
GAN_WU_HE_DELTA = 6


# ── 流年评分（确定性加分表） ──────────────────────────

def score_year(
    ri_gan: str, ri_zhi: str, flow_gz: str, dayun_gz: str | None
) -> tuple[int, list[str]]:
    """单个流年评分。返回 (score, 依据列表)。夹取 20~95。"""
    score = 50
    reasons: list[str] = []

    # 1) 流年天干 vs 日主（十神）+ 天干五合附加
    rel = stem_relation(ri_gan, flow_gz[0])
    delta, name = _STEM_DELTA[rel]
    score += delta
    if name:
        reasons.append(name)
    if GAN_WU_HE.get(ri_gan) == flow_gz[0]:
        score += GAN_WU_HE_DELTA
        reasons.append("天干五合")

    # 2) 流年地支 vs 日支
    flow_zhi = flow_gz[1]
    if zhi_liu_chong(ri_zhi) == flow_zhi:
        score -= 18
        reasons.append("地支相冲")
    elif zhi_liu_he(ri_zhi) == flow_zhi:
        score += 15
        reasons.append("地支六合")
    elif ri_zhi == flow_zhi:
        score += 5
        reasons.append("地支伏吟")

    # 3) 大运干 vs 日主（食伤/财 +8，官杀 −8）
    if dayun_gz:
        dy_rel = stem_relation(ri_gan, dayun_gz[0])
        if dy_rel in ("output", "wealth"):
            score += 8
            reasons.append(f"大运{_STEM_DELTA[dy_rel][1]}")
        elif dy_rel == "power":
            score -= 8
            reasons.append("大运官杀")

    # 4) 大运支 vs 流年支（冲 −10 / 合 +10）
    if dayun_gz:
        dy_zhi = dayun_gz[1]
        if zhi_liu_chong(dy_zhi) == flow_zhi:
            score -= 10
            reasons.append("运冲流年")
        elif zhi_liu_he(dy_zhi) == flow_zhi:
            score += 10
            reasons.append("运合流年")

    # 5) 确定性微扰（原项目口径：干支字符码哈希，±5）
    score += (ord(flow_gz[0]) + ord(flow_gz[1])) * 7 % 11 - 5

    return max(20, min(95, score)), reasons or ["流年平稳"]


# ── OHLC 构造（close = score） ────────────────────────

def build_ohlc(score: float) -> dict:
    """由分数推导蜡烛四值。吉年（≥50）close>open，凶年 close<open。"""
    volatility = abs(score - 50) / 10 + 3
    high = min(100, round(score + volatility * 1.5))
    low = max(0, round(score - volatility * 1.2))
    offset = round(volatility * 0.3)
    open_ = score - offset if score >= 50 else score + offset
    open_ = max(low, min(high, open_))
    return {"open": open_, "close": score, "high": high, "low": low}


# ── 移动平均 ────────────────────────────────────────

def moving_average(scores: list[int], window: int) -> list[float | None]:
    """简单移动平均，前 window−1 位为 None，保留 1 位小数。"""
    out: list[float | None] = []
    for i in range(len(scores)):
        if i + 1 < window:
            out.append(None)
        else:
            out.append(round(sum(scores[i + 1 - window : i + 1]) / window, 1))
    return out


# ── 骨架与年度K线 ──────────────────────────────────

def _birth_year(chart_row) -> int:
    norm = chart_row.input_normalized or {}
    if isinstance(norm, dict) and norm.get("true_solar_year"):
        return int(norm["true_solar_year"])
    raw = chart_row.input_raw or {}
    return int(raw["year"])


def _dayun_for(pan: dict, year: int) -> dict | None:
    for d in pan.get("大运") or []:
        if d["起"] <= year <= d["止"]:
            return d
    return None


def build_life_timeline(chart_row, total_years: int = 100) -> list[dict]:
    """人生骨架：逐年（虚岁1~100）年份/流年干支/当前大运。"""
    birth = _birth_year(chart_row)
    pan = chart_row.chart or {}
    dayun_list = pan.get("大运") or []
    points = []
    for i in range(total_years):
        year = birth + i
        dy = _dayun_for(pan, year)
        if dy:
            da_yun = dy["干支"]
        elif dayun_list and year < dayun_list[0]["起"]:
            da_yun = "童限"
        else:
            da_yun = "晚运"
        points.append({
            "age": i + 1,
            "year": year,
            "ganZhi": year_ganzhi(year),
            "daYun": da_yun,
        })
    return points


def generate_yearly(chart_row, timeline: list[dict] | None = None) -> dict:
    """本地确定性年度K线全集。"""
    pan = chart_row.chart or {}
    ri_gan = pan["四柱"]["日"][0]
    ri_zhi = pan["四柱"]["日"][1]
    timeline = timeline or build_life_timeline(chart_row)

    points = []
    for item in timeline:
        score, reasons = score_year(ri_gan, ri_zhi, item["ganZhi"], item["daYun"] if item["daYun"] not in ("童限", "晚运") else None)
        p = {**item, **build_ohlc(score), "score": score, "reason": "·".join(reasons), "source": "local"}
        points.append(p)

    scores = [p["score"] for p in points]
    ma5 = moving_average(scores, 5)
    ma10 = moving_average(scores, 10)
    for p, m5, m10 in zip(points, ma5, ma10):
        p["ma5"], p["ma10"] = m5, m10

    by_score = sorted(points, key=lambda p: p["score"], reverse=True)
    best = [{k: p[k] for k in ("age", "year", "ganZhi", "score", "reason")} for p in by_score[:3]]
    worst = [{k: p[k] for k in ("age", "year", "ganZhi", "score", "reason")} for p in by_score[-3:][::-1]]

    avg = round(sum(scores) / len(scores), 1)
    theme = "强势盘面" if avg >= 65 else "稳中有升" if avg >= 55 else "平稳盘面" if avg >= 45 else "蓄势盘面"
    lucky_years = sum(1 for s in scores if s >= 60)
    tough_years = sum(1 for s in scores if s < 40)

    # 大运分段均分（图表分区与导航）
    dayun_periods = []
    for d in pan.get("大运") or []:
        seg = [p for p in points if p["daYun"] == d["干支"]]
        if seg:
            dayun_periods.append({
                "name": d["干支"], "起": d["起"], "止": d["止"],
                "avg_score": round(sum(p["score"] for p in seg) / len(seg), 1),
            })

    return {
        "points": points,
        "best_years": best,
        "worst_years": worst,
        "summary": {
            "avg_score": avg,
            "theme": theme,
            "lucky_years_count": lucky_years,
            "tough_years_count": tough_years,
        },
        "dayun_periods": dayun_periods,
        "policy_version": KLINE_POLICY_VERSION,
        "note": "评分为流年干支与原局、大运作用的确定性量化（基准50±规则修正），研究参考口径，非吉凶断言。",
    }


# ── 月度K线（近12月+未来24月） ────────────────────────

_MONTH_THEME_BANDS = [
    (70, "势如破竹"), (60, "稳步上行"), (50, "平稳蓄势"), (40, "低位调整"), (0, "蛰伏守成"),
]


def _month_theme(score: int) -> str:
    for th, name in _MONTH_THEME_BANDS:
        if score >= th:
            return name
    return "蛰伏守成"


def generate_monthly(chart_row, months: int = 36) -> dict:
    """36 个月流月K线：当月往前 12 个月、往后 23 个月。"""
    pan = chart_row.chart or {}
    ri_gan = pan["四柱"]["日"][0]
    ri_zhi = pan["四柱"]["日"][1]

    now = datetime.now()
    total = now.year * 12 + (now.month - 1)  # 当月序号
    seq = range(total - 12, total - 12 + months)

    points = []
    for idx in seq:
        y, m0 = divmod(idx, 12)
        m = m0 + 1
        gz = month_ganzhi(y, m)
        dayun = _dayun_for(pan, y)
        score, reasons = score_year(ri_gan, ri_zhi, gz, dayun["干支"] if dayun else None)
        score = max(25, min(90, score))  # 月度夹取 25~90
        p = {
            "year": y, "month": m,
            "label": f"{y}-{m:02d}",
            "ganZhi": gz,
            "daYun": dayun["干支"] if dayun else "—",
            **build_ohlc(score), "score": score,
            "theme": _month_theme(score),
            "reason": "·".join(reasons), "source": "local",
        }
        points.append(p)

    scores = [p["score"] for p in points]
    ma5 = moving_average(scores, 5)
    for p, m5 in zip(points, ma5):
        p["ma5"] = m5

    by_score = sorted(points, key=lambda p: p["score"], reverse=True)
    return {
        "points": points,
        "best_months": [{k: p[k] for k in ("label", "ganZhi", "score", "reason")} for p in by_score[:3]],
        "worst_months": [{k: p[k] for k in ("label", "ganZhi", "score", "reason")} for p in by_score[-3:][::-1]],
        # 当月主题与关键日期（确定性：按流日评分取当月峰谷日）
        "current_month": {
            "label": f"{now.year}-{now.month:02d}",
            "theme": _month_theme(next((p["score"] for p in points if p["year"] == now.year and p["month"] == now.month), 50)),
            "key_dates": _month_key_dates(chart_row, now.year, now.month),
        },
        "policy_version": KLINE_POLICY_VERSION,
        "note": "流月评分同年度口径，基准 50、夹取 25~90。",
    }


def _month_key_dates(chart_row, year: int, month: int, top: int = 2) -> list[dict]:
    """当月关键日期：流日评分最高/最低各 top 天（确定性）。"""
    from calendar import monthrange
    from datetime import date

    pan = chart_row.chart or {}
    ri_gan = pan["四柱"]["日"][0]
    ri_zhi = pan["四柱"]["日"][1]
    rows = []
    for day in range(1, monthrange(year, month)[1] + 1):
        d = date(year, month, day)
        gz = ganzhi_at(d.year, d.month, d.day)["day"]
        dayun = _dayun_for(pan, d.year)
        score, _ = score_year(ri_gan, ri_zhi, gz, dayun["干支"] if dayun else None)
        rows.append({"date": d.isoformat(), "day": day, "ganZhi": gz, "score": max(20, min(90, score))})
    ranked = sorted(rows, key=lambda r: r["score"], reverse=True)
    picked = [
        {**{k: r[k] for k in ("date", "day", "ganZhi", "score")}, "event": "旺日：宜推进重要事项"}
        for r in ranked[:top]
    ] + [
        {**{k: r[k] for k in ("date", "day", "ganZhi", "score")}, "event": "弱日：宜守，缓重大决定"}
        for r in sorted(ranked[-top:], key=lambda r: r["score"])
    ]
    return sorted(picked, key=lambda r: r["day"])


# ── 今日评分 ────────────────────────────────────────

def daily_fortune_score(chart_row, dt: datetime | None = None) -> dict:
    """今日运势评分：干支关系 + 十神四维修正（确定性）。"""
    from .daily import almanac

    alm = almanac(dt)
    day_gz = alm["day_gz"]
    month_gz = alm["month_gz"]
    year_gz = alm["year_gz"]

    pan = chart_row.chart or {}
    ri_gan = pan["四柱"]["日"][0]
    ri_zhi = pan["四柱"]["日"][1]

    score = 50
    reasons: list[str] = []

    rel = stem_relation(ri_gan, day_gz[0])
    delta, name = _STEM_DELTA[rel]
    score += delta
    if name:
        reasons.append(f"日干{name}")
    if GAN_WU_HE.get(ri_gan) == day_gz[0]:
        score += GAN_WU_HE_DELTA
        reasons.append("日干五合")

    day_zhi = day_gz[1]
    if zhi_liu_chong(ri_zhi) == day_zhi:
        score -= 12  # −15×0.8
        reasons.append("日支相冲")
    elif zhi_liu_he(ri_zhi) == day_zhi:
        score += 8  # +15×0.8
        reasons.append("日支六合")

    # 月令、流年天干的轻度修正（各取半权）
    for gz, tag in ((month_gz, "流月"), (year_gz, "流年")):
        m_rel = stem_relation(ri_gan, gz[0])
        m_delta, _ = _STEM_DELTA[m_rel]
        score += round(m_delta / 2)
        if m_delta:
            reasons.append(f"{tag}{_STEM_DELTA[m_rel][1]}")

    score = max(1, min(100, score))

    # 四维：以今日日干相对日主的十神定向修正
    aspect_base = {"career": 50, "wealth": 50, "relationship": 50, "health": 50}
    aspect_delta = {
        "output": ("career", 15), "wealth": ("wealth", 20),
        "power": ("relationship", 10), "resource": ("health", 10),
        "identical": ("career", 5), "same_element": ("wealth", 5),
    }
    key, val = aspect_delta.get(rel, ("career", 0))
    aspect_base[key] = max(1, min(100, aspect_base[key] + val))
    aspect_base = {k: max(1, min(100, v)) for k, v in aspect_base.items()}

    return {
        "day_ganzhi": day_gz,
        "overall_score": score,
        "aspects": aspect_base,
        "basis": "·".join(reasons) or "平稳之日",
        **_daily_derivations(GAN_WUXING[ri_gan], day_gz, ri_zhi, score, dt or datetime.now()),
        "policy_version": KLINE_POLICY_VERSION,
        "note": "评分为干支作用量化研究参考。",
    }


# ── AI 结果校验修复 ──────────────────────────────────

def merge_ai_points(local_points: list[dict], ai_points: list[dict]) -> dict:
    """AI 年度点校验修复：去重/夹取/补齐/OHLC 重导。

    返回 {points, mode, ai_count}；mode: "ai"（AI为主局部补齐）| "fallback"（AI点不足30，整体本地）。
    OHLC 一律按 score 服务端重导，保证蜡烛约束恒成立。
    """
    by_year: dict[int, dict] = {}
    for raw in ai_points or []:
        if not isinstance(raw, dict):
            continue
        try:
            year = int(raw.get("year"))
            score = round(float(raw.get("score")))
        except (TypeError, ValueError):
            continue
        if not (1900 <= year <= 2200) or not (1 <= score <= 100):
            continue
        if year in by_year:
            continue
        reason = str(raw.get("reason") or "").strip()[:80] or "AI 批断（未给依据）"
        by_year[year] = {"score": score, "reason": reason, "source": "ai"}

    ai_count = len(by_year)
    local_by_year = {p["year"]: p for p in local_points}

    if ai_count < 30:
        return {"points": local_points, "mode": "fallback", "ai_count": ai_count}

    points = []
    for lp in local_points:
        ai = by_year.get(lp["year"])
        if ai:
            score = max(20, min(95, ai["score"]))
            points.append({**lp, **build_ohlc(score), "score": score, "reason": ai["reason"], "source": "ai"})
        else:
            points.append({**lp, "source": "local"})

    scores = [p["score"] for p in points]
    ma5 = moving_average(scores, 5)
    ma10 = moving_average(scores, 10)
    for p, m5, m10 in zip(points, ma5, ma10):
        p["ma5"], p["ma10"] = m5, m10

    return {"points": points, "mode": "ai", "ai_count": ai_count}


def build_kline_ai_payload(chart_row, timeline: list[dict]) -> dict:
    """AI 深批 payload：出生信息 + 盘面 + 规则粗筛摘要 + 完整流年骨架。"""
    from .rule_reading import build_rule_reading

    rule = build_rule_reading({"chart": chart_row.chart, "engine_version": chart_row.engine_version})
    return {
        "说明": "流年骨架已由确定性引擎生成（虚岁口径），请逐年给出评分与批断。",
        "出生": {
            "性别": (chart_row.input_raw or {}).get("gender"),
            "真太阳时": (chart_row.input_normalized or {}).get("true_solar_datetime"),
            "出生年": _birth_year(chart_row),
        },
        "四柱": chart_row.chart.get("四柱"),
        "十神": chart_row.chart.get("十神"),
        "规则粗筛": {
            "调候": rule["tiaohou"]["yongshen"],
            "旺衰": {k: rule["wangshuai"][k] for k in ("得令", "得地", "得生", "得助", "tendency")},
            "格局": rule["geju"]["格局"],
        },
        "大运": chart_row.chart.get("大运"),
        "流年骨架": timeline,
        "任务": "按系统协议输出 chartPoints（覆盖骨架全部年份）与 keyYears。",
    }


# ── 日K线（61天：过去30 + 今日 + 未来30） ───────────────────

def generate_daily_kline(chart_row, days: int = 61) -> dict:
    """日级K线：流日干支逐日评分（同年度口径，含大运轻度修正）。"""
    from datetime import timedelta

    pan = chart_row.chart or {}
    ri_gan = pan["四柱"]["日"][0]
    ri_zhi = pan["四柱"]["日"][1]

    today = datetime.now().date()
    back = days // 2
    points = []
    for i in range(days):
        d = today + timedelta(days=i - back)
        gz = ganzhi_at(d.year, d.month, d.day)
        day_gz = gz["day"]
        dayun = _dayun_for(pan, d.year)
        score, reasons = score_year(ri_gan, ri_zhi, day_gz, dayun["干支"] if dayun else None)
        score = max(20, min(90, score))
        quality = (
            "大吉" if score >= 75 else "吉" if score >= 60 else "平" if score >= 45 else "小凶" if score >= 30 else "大凶"
        )
        points.append({
            "date": d.isoformat(),
            "label": f"{d.month:02d}-{d.day:02d}",
            "year": d.year,
            "month": d.month,
            "ganZhi": day_gz,
            "daYun": dayun["干支"] if dayun else "—",
            **build_ohlc(score), "score": score,
            "quality": quality,
            "reason": "·".join(reasons), "source": "local",
        })

    scores = [p["score"] for p in points]
    by_score = sorted(points, key=lambda p: p["score"], reverse=True)
    return {
        "points": points,
        "best_days": [{k: p[k] for k in ("date", "label", "ganZhi", "score", "reason")} for p in by_score[:3]],
        "worst_days": [{k: p[k] for k in ("date", "label", "ganZhi", "score", "reason")} for p in by_score[-3:][::-1]],
        "avg_score": round(sum(scores) / len(scores), 1),
        "policy_version": KLINE_POLICY_VERSION,
        "note": "流日评分同年度口径（基准50、夹取20~90），民俗文化研究参考。",
    }


# ── 今日运势衍生（幸运色/数字/吉时/建议，确定性规则表） ─────────

_LUCKY_NUMBERS = {
    "木": [3, 8, 21, 26, 39], "火": [2, 7, 14, 27, 34], "土": [5, 10, 15, 20, 30],
    "金": [4, 9, 18, 22, 31], "水": [1, 6, 13, 24, 36],
}
_LUCKY_COLORS = {
    "木": ["绿", "青", "翠"], "火": ["红", "紫", "橙"], "土": ["黄", "棕", "米"],
    "金": ["白", "金", "银"], "水": ["黑", "蓝", "灰"],
}
_ZHI_ORDER = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"]
_ZHI_ANIMAL = dict(zip(_ZHI_ORDER, ["鼠", "牛", "虎", "兔", "龙", "蛇", "马", "羊", "猴", "鸡", "狗", "猪"]))
_HOURS_CN = dict(zip(_ZHI_ORDER, ["23-01时", "01-03时", "03-05时", "05-07时", "07-09时", "09-11时", "11-13时", "13-15时", "15-17时", "17-19时", "19-21时", "21-23时"]))

_ADVICE_HIGH = ["重要事项可安排在今日推进", "适合主动出击：谈合作、做决策", "人缘在线，社交场合易得助力"]
_ADVICE_MID = ["稳扎稳打，按计划推进即可", "不宜冒进，重要决定可再斟酌一日", "例行事务为主，留意细节"]
_ADVICE_LOW = ["今日宜守不宜攻，缓一缓", "重要签约/决策尽量避开今日", "休整充电为主，早睡养神"]


def _auspicious_hours(day_zhi: str, day_master_wx: str, ri_zhi: str) -> list[str]:
    """吉时：按时支与日支六合/三合、五行生日主打分，取前三。"""
    from ..engines.bazi.bazi_engine import san_he_ju

    scored = []
    for h in _ZHI_ORDER:
        s = 0
        if zhi_liu_he(day_zhi) == h:
            s += 2
        ju = san_he_ju(day_zhi)
        if ju and h in ju[0] and h != day_zhi:
            s += 2
        if zhi_wuxing(h) == day_master_wx:
            s += 1
        if h == ri_zhi:
            s += 1
        scored.append((s, h))
    scored.sort(reverse=True)
    top = [h for s, h in scored[:3] if s > 0]
    return [f"{h}时（{_HOURS_CN[h]}）" for h in top] or [f"午时（{_HOURS_CN['午']}）"]


def _daily_derivations(day_master_wx: str, day_gz: str, ri_zhi: str, overall: int, dt: datetime) -> dict:
    lucky_numbers = list(_LUCKY_NUMBERS[day_master_wx])
    lucky_numbers += [dt.month, dt.day, dt.month + dt.day]  # 日期衍生数
    seen, uniq = set(), []
    for n in lucky_numbers:
        if n not in seen and 0 < n <= 99:
            seen.add(n)
            uniq.append(n)
    advice_pool = _ADVICE_HIGH if overall > 70 else _ADVICE_MID if overall >= 40 else _ADVICE_LOW
    return {
        "lucky_numbers": uniq[:5],
        "lucky_colors": _LUCKY_COLORS[day_master_wx],
        "auspicious_hours": _auspicious_hours(day_gz[1], day_master_wx, ri_zhi),
        "advice": advice_pool[:3],
        "warnings": (
            ["五行偏枯之日，注意节奏与休息"] if overall < 40 else []
        ),
    }


# ── 年度报告衍生（机会/危机/生肖相合，确定性） ────────────────

_SECTOR_BY_REL = {
    "wealth": ("投资理财·商业变现", "财星得力"),
    "output": ("创作表达·技术输出", "食伤生财"),
    "resource": ("学业深造·资质考证", "印星加持"),
    "power": ("职位晋升·体制机遇", "官杀得用"),
    "identical": ("合伙协作·人脉经营", "比肩帮身"),
}
_SAN_HE_GROUPS = [("申", "子", "辰"), ("亥", "卯", "未"), ("寅", "午", "戌"), ("巳", "酉", "丑")]


def _zodiac_compat(year_zhi: str) -> dict:
    """流年生肖的三合/六合相生与冲刑害相挑战。"""
    favorable: list[str] = []
    for g in _SAN_HE_GROUPS:
        if year_zhi in g:
            favorable += [z for z in g if z != year_zhi]
    if zhi_liu_he(year_zhi):
        favorable.append(zhi_liu_he(year_zhi))
    challenging = [zhi_liu_chong(year_zhi)] + list(zhi_xing(year_zhi))
    if zhi_hai(year_zhi):
        challenging.append(zhi_hai(year_zhi))
    fav_names = [f"{_ZHI_ANIMAL[z]}（{_ZHI_ORDER.index(z)+1}月气场相合）" for z in favorable if z in _ZHI_ANIMAL]
    cha_names = [f"{_ZHI_ANIMAL[z]}（气场相冲/刑/害）" for z in challenging if z in _ZHI_ANIMAL]
    return {
        "year_zodiac": _ZHI_ANIMAL[year_zhi],
        "favorable": fav_names,
        "challenging": cha_names or [],
        "neutral_note": "其余生肖为中性气场。",
    }


def yearly_report(chart_row, year: int, yearly: dict | None = None) -> dict:
    """年度深读衍生：流月旺弱、机会窗口、危机期与缓解、生肖相合。"""
    yearly = yearly or generate_yearly(chart_row)
    points = yearly["points"]

    # 流月（该年12个月，月干支五虎遁口径）
    pan = chart_row.chart or {}
    ri_gan = pan["四柱"]["日"][0]
    ri_zhi = pan["四柱"]["日"][1]
    months = []
    for m in range(1, 13):
        gz = month_ganzhi(year, m)
        dayun = _dayun_for(pan, year)
        score, _ = score_year(ri_gan, ri_zhi, gz, dayun["干支"] if dayun else None)
        months.append({"month": m, "ganZhi": gz, "score": max(25, min(90, score))})
    favorable = [m["month"] for m in months if m["score"] >= 65][:4]
    challenging = [m["month"] for m in sorted(months, key=lambda x: x["score"]) if m["score"] < 45][:4]

    # 机会窗口：当前年及以后的旺年，按十神归类板块
    now_year = datetime.now().year
    opportunities = []
    for p in points:
        if p["year"] < now_year or p["score"] < 70 or len(opportunities) >= 5:
            continue
        rel = stem_relation(ri_gan, p["ganZhi"][0])
        sector, basis = _SECTOR_BY_REL.get(rel, ("综合运势", "干支相得"))
        opportunities.append({"year": p["year"], "sector": sector, "potential": "高" if p["score"] >= 78 else "中", "basis": f"{p['reason']}（{basis}）"})

    # 危机期：连续 ≥2 年评分 <40 的区段
    crises = []
    run: list[dict] = []
    for p in points:
        if p["score"] < 40:
            run.append(p)
        else:
            if len(run) >= 2:
                crises.append(run)
            run = []
    if len(run) >= 2:
        crises.append(run)
    crisis_times = []
    for seg in crises:
        avg = sum(p["score"] for p in seg) / len(seg)
        crisis_times.append({
            "start_year": seg[0]["year"], "end_year": seg[-1]["year"],
            "severity": "高" if avg < 32 else "中",
            "description": "、".join({p["reason"].split("·")[0] for p in seg[:3]}) + f" 连续低位（均分{round(avg,1)}）",
            "mitigation": "守成为主：避免高杠杆与重大变更，健康体检、储备现金流，聚焦能力积累待运转。",
        })

    return {
        "year": year,
        "months": months,
        "favorable_months": favorable,
        "challenging_months": challenging,
        "opportunities": opportunities,
        "crisis_times": crisis_times,
        "zodiac_compatibility": _zodiac_compat(year_ganzhi(year)[1]),
        "policy_version": KLINE_POLICY_VERSION,
        "note": "机会/危机为K线评分衍生研究口径，非吉凶断言。",
    }


# ── Web3/币圈运势（本地确定性层） ──────────────────────────

_TRADE_STYLE_BY_WX = {
    "木": ("趋势跟随型", "善抓早期叙事，忌频繁换仓；适合左侧分批建仓"),
    "火": ("热点动量型", "对市场情绪敏感，赚钱快亏钱也快；严格止损是生命线"),
    "土": ("定投囤币型", "稳字当头，现货定投+长持优于短线"),
    "金": ("纪律波段型", "规则化交易，止盈止损机械执行"),
    "水": ("套利对冲型", "善用工具与流动性，多策略并行"),
}


def crypto_fortune_local(chart_row, yearly: dict | None = None) -> dict:
    """Web3 运势本地层：偏财强度 / 交易风格 / 暴富流年 / 风险流年（确定性）。"""
    pan = chart_row.chart or {}
    ri_gan = pan["四柱"]["日"][0]
    ri_gan_wx = GAN_WUXING[ri_gan]
    # 八字五行计数（四柱干支8字直接统计，不依赖规则报告的旺衰前置）
    counts: dict[str, int] = {}
    for gz in pan["四柱"].values():
        counts[GAN_WUXING[gz[0]]] = counts.get(GAN_WUXING[gz[0]], 0) + 1
        counts[ZHI_WUXING[gz[1]]] = counts.get(ZHI_WUXING[gz[1]], 0) + 1
    total = sum(counts.values()) or 8
    # 偏财 = 我克之五行的占比（十神财星强度的粗筛）
    wealth_wx = {"木": "土", "火": "金", "土": "水", "金": "木", "水": "火"}[ri_gan_wx]
    wealth_ratio = counts.get(wealth_wx, 0) / total
    strength = "强" if wealth_ratio >= 0.25 else "中" if wealth_ratio >= 0.12 else "弱"

    yearly = yearly or generate_yearly(chart_row)
    now_year = datetime.now().year
    future = [p for p in yearly["points"] if now_year <= p["year"] <= now_year + 20]
    rich_years = [
        {"year": p["year"], "score": p["score"], "basis": p["reason"]}
        for p in sorted(future, key=lambda x: x["score"], reverse=True)
        if p["score"] >= 70 and "财" in p["reason"]
    ][:3] or [{"year": p["year"], "score": p["score"], "basis": p["reason"]} for p in sorted(future, key=lambda x: x["score"], reverse=True)[:3]]
    risk_years = [
        {"year": p["year"], "score": p["score"], "basis": p["reason"]}
        for p in sorted(future, key=lambda x: x["score"])
        if p["score"] < 45 and ("官杀" in p["reason"] or "冲" in p["reason"])
    ][:3]

    style_name, style_tip = _TRADE_STYLE_BY_WX[ri_gan_wx]
    return {
        "wealth_element": wealth_wx,
        "wealth_strength": strength,
        "wealth_ratio": round(wealth_ratio, 2),
        "trade_style": style_name,
        "style_tip": style_tip,
        "rich_years": rich_years,
        "risk_years": risk_years,
        "policy_version": KLINE_POLICY_VERSION,
        "note": "Web3 板块为传统命理偏财视角的娱乐性研究参考，不构成任何投资建议。",
        "disclaimer": "币市有风险，本内容与投资建议无关。",
    }
