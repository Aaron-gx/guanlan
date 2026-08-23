"""人物档案 CRUD（软删除）。"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlmodel import Session, select

from ..db import get_session
from ..models import Person
from ..security import require_user

router = APIRouter(prefix="/person", tags=["person"])


class BirthProfileBody(BaseModel):
    """档案出生信息（结构对齐排盘原始输入，个人中心可直接维护）。"""

    calendar_type: str = Field(default="solar", pattern="^(solar|lunar)$")
    year: int = Field(ge=1900, le=2100)
    month: int = Field(ge=1, le=12)
    day: int = Field(ge=1, le=31)
    hour: int = Field(ge=0, le=23)
    minute: int = Field(default=0, ge=0, le=59)
    is_leap_month: bool = False
    longitude: float | None = Field(default=None, ge=70, le=140)
    birth_place: str = Field(default="", max_length=100)


class PersonBody(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    gender: str = Field(pattern="^(male|female)$")
    relation: str = Field(default="", max_length=40)
    note: str = Field(default="", max_length=500)
    birth_profile: BirthProfileBody | None = None


class PersonPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=40)
    gender: str | None = Field(default=None, pattern="^(male|female)$")
    relation: str | None = Field(default=None, max_length=40)
    note: str | None = Field(default=None, max_length=500)
    birth_profile: BirthProfileBody | None = Field(
        default=None, description="传入则覆盖档案出生信息；不传不改（不支持清除）"
    )


def _get_or_404(session: Session, person_id: int) -> Person:
    person = session.get(Person, person_id)
    if person is None or person.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "人物不存在")
    return person


@router.get("")
def list_persons(session: Session = Depends(get_session), username: str = Depends(require_user)):
    persons = session.exec(
        select(Person).where(Person.deleted_at.is_(None)).order_by(Person.id)  # type: ignore[union-attr]
    ).all()
    return [
        {
            "id": p.id,
            "name": p.name,
            "gender": p.gender,
            "relation": p.relation,
            "note": p.note,
            "birth_profile": p.birth_profile,
            "created_at": p.created_at.isoformat(),
        }
        for p in persons
    ]


@router.post("", status_code=201)
def create_person(
    body: PersonBody, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    person = Person(
        name=body.name,
        gender=body.gender,
        relation=body.relation,
        note=body.note,
        birth_profile=body.birth_profile.model_dump() if body.birth_profile else None,
    )
    session.add(person)
    session.commit()
    session.refresh(person)
    return {"id": person.id}


@router.get("/{person_id}")
def get_person(
    person_id: int, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    p = _get_or_404(session, person_id)
    return {
        "id": p.id,
        "name": p.name,
        "gender": p.gender,
        "relation": p.relation,
        "note": p.note,
        "birth_profile": p.birth_profile,
        "created_at": p.created_at.isoformat(),
    }


@router.patch("/{person_id}")
def patch_person(
    person_id: int,
    body: PersonPatch,
    session: Session = Depends(get_session),
    username: str = Depends(require_user),
):
    p = _get_or_404(session, person_id)
    if body.name is not None:
        p.name = body.name
    if body.gender is not None:
        p.gender = body.gender
    if body.relation is not None:
        p.relation = body.relation
    if body.note is not None:
        p.note = body.note
    if body.birth_profile is not None:
        p.birth_profile = body.birth_profile.model_dump()
    session.add(p)
    session.commit()
    return {"ok": True}


@router.delete("/{person_id}")
def delete_person(
    person_id: int, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    """软删除：命盘与解读保留可溯，人物不再出现在列表。"""
    from datetime import UTC, datetime

    p = _get_or_404(session, person_id)
    p.deleted_at = datetime.now(UTC)
    session.add(p)
    session.commit()
    return {"ok": True, "soft_deleted": True}
