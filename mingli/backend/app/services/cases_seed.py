# -*- coding: utf-8 -*-
"""名人案例库：种子装载（幂等）与相似度计算。

种子来源：life-kline celebrity_cases.json（25 例：人物/公司/AI产品/币种/时代），
出生当地时间已换算为北京时间并做真太阳时校正后由本引擎排盘存档。
相似度采用 life-kline 服务端计分制：年25/月25/日30/时20，满分100。
"""
from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace

from sqlmodel import Session, select

from ..engines.bazi.adapter import paipan_from_raw
from ..models import CelebrityCase
from . import kline
from ..engines.bazi.bazi_engine import GAN_WUXING, ZHI_WUXING

SEED_FILE = Path(__file__).resolve().parent.parent / "data" / "celebrity_cases.json"


def seed_celebrities(session: Session) -> int:
    """表空/增量时灌入种子（按 slug 幂等）。返回新增条数。"""
    if not SEED_FILE.exists():
        return 0
    rows = json.loads(SEED_FILE.read_text(encoding="utf-8"))
    existing = set(session.exec(select(CelebrityCase.slug)).all())
    added = 0
    for item in rows:
        if item["slug"] in existing:
            continue
        added += 1
        bj = item["beijing"]
        raw = {
            "calendar_type": "solar",
            "year": bj["year"], "month": bj["month"], "day": bj["day"],
            "hour": bj["hour"], "minute": bj["minute"],
            "gender": item["gender"],
            "longitude": item["longitude"],
            "birth_place": item["birth_place"],
        }
        try:
            shell = paipan_from_raw(raw)
            pan = shell["chart"]
            shim = SimpleNamespace(
                chart=pan,
                input_raw=raw,
                input_normalized=shell["input_normalized"],
                engine_version=shell.get("engine_version", ""),
            )
            yearly = kline.generate_yearly(shim)
            four = pan["四柱"]
            digest = {
                "日主": four["日"][0],
                "日主五行": GAN_WUXING[four["日"][0]],
                "十神": pan.get("十神"),
                "大运": (pan.get("大运") or [])[:4],
                "engine_name": shell.get("engine_name", ""),
                "engine_version": shell.get("engine_version", ""),
            }
            summary = {
                "best_years": yearly["best_years"],
                "worst_years": yearly["worst_years"],
                "avg_score": yearly["summary"]["avg_score"],
                "theme": yearly["summary"]["theme"],
                "policy_version": yearly["policy_version"],
            }
        except Exception as e:  # noqa: BLE001 — 单条失败不阻断整批种子
            four, digest, summary = {}, {"error": str(e)[:120]}, {}

        session.add(CelebrityCase(
            slug=item["slug"],
            name=item["name"],
            name_en=item.get("name_en", ""),
            category=item.get("category", ""),
            birth_date=item.get("birth_date", ""),
            birth_place=item.get("birth_place", ""),
            longitude=item.get("longitude"),
            latitude=item.get("latitude"),
            gender=item.get("gender", "male"),
            accuracy="full",
            four_pillars=four,
            chart_digest=digest,
            kline_summary=summary,
            description=item.get("description", ""),
            tags=item.get("tags", []),
        ))
    if added:
        session.commit()
    return added


# ── 八字相似度（life-kline 服务端计分制） ────────────────────

_PILLAR_MAX = {"年": 25, "月": 25, "日": 30, "时": 20}


def _pillar_score(mine: str, theirs: str, key: str, is_day: bool = False) -> tuple[int, str]:
    """单柱得分：(得分, 说明)。"""
    top = _PILLAR_MAX[key]
    if mine == theirs:
        return top, "完全相同"
    if len(mine) == 2 and len(theirs) == 2:
        stem_same = mine[0] == theirs[0]
        stem_el = GAN_WUXING.get(mine[0]) == GAN_WUXING.get(theirs[0])
        zhi_el = ZHI_WUXING.get(mine[1]) == ZHI_WUXING.get(theirs[1])
        if is_day:
            # 日柱：日主同干权重高
            pts, notes = 0, []
            if stem_same:
                pts += 15
                notes.append("日主同干")
            elif stem_el:
                pts += 8
                notes.append("日主同五行")
            if zhi_el:
                pts += 8
                notes.append("日支同五行")
            return pts, "·".join(notes) if notes else "无匹配"
        pts, notes = 0, []
        if stem_el:
            pts += 10
            notes.append("干同五行")
        if zhi_el:
            pts += 10
            notes.append("支同五行")
        return pts, "·".join(notes) if notes else "无匹配"
    return 0, "无匹配"


def similarity(my_pillars: dict, their_pillars: dict) -> dict:
    """两盘四柱相似度。入参形如 {'年':'庚午','月':'辛巳','日':'庚辰','时':'辛巳'}。"""
    details = []
    total = 0
    for key in ("年", "月", "日", "时"):
        mine = my_pillars.get(key, "")
        theirs = their_pillars.get(key, "")
        pts, note = _pillar_score(mine, theirs, key, is_day=(key == "日"))
        total += pts
        details.append({
            "pillar": f"{key}柱",
            "mine": mine, "theirs": theirs,
            "points": pts, "max": _PILLAR_MAX[key], "note": note,
        })
    pct = round(total / 100 * 100)
    level = "甚高" if total >= 80 else "较高" if total >= 60 else "中等" if total >= 40 else "偏低"
    return {
        "match_points": total,
        "max_points": 100,
        "percentage": pct,
        "details": details,
        "interpretation": f"四柱匹配 {total}/100（{level}）：年月日时逐柱比对干支与五行。",
    }
