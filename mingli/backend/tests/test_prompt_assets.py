# -*- coding: utf-8 -*-
"""Prompt 资产回归：5 文件可载、元数据可解析、正文含 schema 标记、网关常量同源。"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.services import ai_gateway as gw  # noqa: E402
from app.services.prompt_assets import get_prompt, list_prompts  # noqa: E402

EXPECTED = {"deep_bazi", "heming", "liuyao", "ziwei_marriage", "kline_ai"}


def test_all_prompt_files_load():
    names = {a.name for a in list_prompts()}
    assert EXPECTED <= names


def test_metadata_parses():
    for a in list_prompts():
        assert a.version >= 1
        assert a.description
        assert a.body.startswith(("你", "你是"))


def test_kline_prompt_schema_markers():
    body = get_prompt("kline_ai").body
    assert "chartPoints" in body
    assert "score" in body
    assert "keyYears" in body
    assert "大凶年份 <40" in body  # 评分纪律


def test_legacy_prompts_parity():
    """迁移后网关常量与文件资产同源（非空且首句一致）。"""
    assert gw.YUEYUAN_SYSTEM == get_prompt("deep_bazi").body
    assert gw.HEMING_SYSTEM == get_prompt("heming").body
    assert gw.LIUYAO_SYSTEM == get_prompt("liuyao").body
    assert gw.ZIWEI_MARRIAGE_SYSTEM == get_prompt("ziwei_marriage").body
    assert "跃渊" in gw.YUEYUAN_SYSTEM
    assert "月老" in gw.HEMING_SYSTEM


def test_parse_json_strips_think_and_fences():
    assert gw._parse_json('<think>推理…</think>```json\n{"a": 1}\n```') == {"a": 1}
    assert gw._parse_json('前置说明 {"b": 2} 后缀') == {"b": 2}
    assert gw._parse_json("完全没有 JSON") is None
