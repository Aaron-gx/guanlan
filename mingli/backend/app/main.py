"""FastAPI 入口。

安全基线（对应《P0 技术设计草案》8.2）：
- 业务接口全部挂 require_user；
- 写接口同源校验（CSRF 防线）；
- 异常堆栈不外泄（非 debug 模式，FastAPI 默认）。
"""
from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import config
from .api import api_router
from .db import init_db


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="mingli · 个人命理系统",
    version="0.1.0",
    lifespan=lifespan,
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def csrf_guard(request: Request, call_next):
    """写接口同源校验：Origin/Referer 必须命中白名单。"""
    if request.url.path.startswith("/api") and request.method not in ("GET", "HEAD", "OPTIONS"):
        origin = request.headers.get("origin") or request.headers.get("referer", "")
        host = request.headers.get("host", "")
        allowed = {f"http://{host}", f"https://{host}", *config.CORS_ORIGINS}
        if origin and not any(origin.startswith(a) for a in allowed):
            return JSONResponse({"detail": "跨站请求被拒绝"}, status_code=403)
    return await call_next(request)


app.include_router(api_router)
