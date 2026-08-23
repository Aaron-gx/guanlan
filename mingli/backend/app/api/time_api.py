"""时间标准化接口。"""
from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..security import require_user
from ..services.time_norm import NormalizeInput, normalize

router = APIRouter(prefix="/time", tags=["time"])


class NormalizeBody(BaseModel):
    calendar_type: str = Field(default="solar", pattern="^(solar|lunar)$")
    year: int = Field(ge=1900, le=2100)
    month: int = Field(ge=1, le=12)
    day: int = Field(ge=1, le=31)
    hour: int = Field(ge=0, le=23)
    minute: int = Field(default=0, ge=0, le=59)
    is_leap_month: bool = False
    timezone: str = "Asia/Shanghai"
    longitude: float | None = Field(default=None, ge=70, le=140)
    birth_place: str = ""


@router.post("/normalize")
def normalize_time(body: NormalizeBody, username: str = Depends(require_user)):
    return normalize(
        NormalizeInput(
            calendar_type=body.calendar_type,
            year=body.year,
            month=body.month,
            day=body.day,
            hour=body.hour,
            minute=body.minute,
            is_leap_month=body.is_leap_month,
            timezone=body.timezone,
            longitude=body.longitude,
            birth_place=body.birth_place,
        )
    )
