"""元信息：健康检查、城市表、口径版本。"""
from __future__ import annotations

from fastapi import APIRouter, Depends

from .. import config
from ..security import require_user
from ..services.time_norm import load_cities

router = APIRouter(tags=["meta"])


@router.get("/health")
def health():
    return {"ok": True}


@router.get("/cities")
def cities(username: str = Depends(require_user)):
    return load_cities()


@router.get("/versions")
def versions(username: str = Depends(require_user)):
    from ..engines.bazi.adapter import ENGINE_NAME, ENGINE_VERSION

    return {
        "calendar_policy": config.CALENDAR_POLICY_VERSION,
        "chart_schema": config.CHART_SCHEMA_VERSION,
        "engines": {"bazi": {"name": ENGINE_NAME, "version": ENGINE_VERSION}},
    }
