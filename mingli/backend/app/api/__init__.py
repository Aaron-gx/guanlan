"""API 路由汇总。"""
from __future__ import annotations

from fastapi import APIRouter

from . import ai, auth, cases, charts, divination, kline, meta, misc, persons, qimen, readings, share, time_api, verify

api_router = APIRouter(prefix="/api")
api_router.include_router(auth.router)
api_router.include_router(meta.router)
api_router.include_router(time_api.router)
api_router.include_router(persons.router)
api_router.include_router(charts.router)
api_router.include_router(readings.router)
api_router.include_router(ai.router)
api_router.include_router(verify.router)
api_router.include_router(misc.router)
api_router.include_router(qimen.router)
api_router.include_router(divination.router)
api_router.include_router(kline.router)
api_router.include_router(cases.router)
api_router.include_router(share.router)
