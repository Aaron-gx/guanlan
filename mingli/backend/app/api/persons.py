"""人物档案 CRUD（软删除）+ 多用户隔离（owner/亲属共享）。"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlmodel import Session, select

from ..db import get_session
from ..models import Person, PersonShare, User
from ..security import require_user
from ..services import access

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


class ShareBody(BaseModel):
    username: str = Field(min_length=1, max_length=40)


def _primary_person_id(session: Session, username: str) -> int | None:
    """当前用户设置的主档案（本人）id。"""
    from ..models import Setting

    key = f"primary_person:{username}"
    s = session.get(Setting, key)
    if not s:
        return None
    try:
        pid = int(s.value)
    except ValueError:
        return None
    p = session.get(Person, pid)
    # 主档案被删或不可见时视为未设置
    if p is None or p.deleted_at is not None or not access.can_read_person(session, p, username):
        return None
    return pid


def _person_public(p: Person, session: Session, username: str, primary_id: int | None = None) -> dict:
    return {
        "id": p.id,
        "name": p.name,
        "gender": p.gender,
        "relation": p.relation,
        "note": p.note,
        "birth_profile": p.birth_profile,
        "owner_username": p.owner_username,
        "is_owner": p.owner_username == username,
        "is_primary": primary_id is not None and p.id == primary_id,
        "created_at": p.created_at.isoformat(),
    }


@router.get("")
def list_persons(session: Session = Depends(get_session), username: str = Depends(require_user)):
    """当前用户可见的档案：自己创建的 + 被共享给自己的（admin 见全部）；主档案（本人）置顶并带标记。"""
    query = select(Person).where(Person.deleted_at.is_(None)).order_by(Person.id)  # type: ignore[union-attr]
    persons = session.exec(query).all()
    primary_id = _primary_person_id(session, username)
    visible = [
        _person_public(p, session, username, primary_id)
        for p in persons
        if access.can_read_person(session, p, username)
    ]
    # 主档案排最前（未设置时保持原序）
    visible.sort(key=lambda row: 0 if row["is_primary"] else 1)
    return visible


@router.post("/{person_id}/set-primary")
def set_primary_person(
    person_id: int, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    """设置主档案（本人）：全站默认以此档案计算（仅档案主人可设置；重复设置幂等）。"""
    from ..models import Setting

    access.assert_person(session, person_id, username, manage=True)
    key = f"primary_person:{username}"
    existing = session.get(Setting, key)
    if existing:
        existing.value = str(person_id)
        session.add(existing)
    else:
        session.add(Setting(key=key, value=str(person_id)))
    session.commit()
    return {"ok": True, "person_id": person_id}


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
        owner_username=username,
    )
    session.add(person)
    session.commit()
    session.refresh(person)
    return {"id": person.id}


@router.get("/{person_id}")
def get_person(
    person_id: int, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    p = access.assert_person(session, person_id, username)
    return _person_public(p, session, username)


@router.patch("/{person_id}")
def patch_person(
    person_id: int,
    body: PersonPatch,
    session: Session = Depends(get_session),
    username: str = Depends(require_user),
):
    p = access.assert_person(session, person_id, username)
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
    """软删除：命盘与解读保留可溯，人物不再出现在列表。仅档案主人/admin。"""
    from datetime import UTC, datetime

    p = access.assert_person(session, person_id, username, manage=True)
    p.deleted_at = datetime.now(UTC)
    session.add(p)
    session.commit()
    return {"ok": True, "soft_deleted": True}


# ── 亲属共享管理（owner/admin） ────────────────────────────

@router.get("/{person_id}/shares")
def list_shares(
    person_id: int, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    access.assert_person(session, person_id, username)
    rows = session.exec(
        select(PersonShare).where(PersonShare.person_id == person_id).order_by(PersonShare.id)  # type: ignore[union-attr]
    ).all()
    return {"person_id": person_id, "shares": [r.username for r in rows]}


@router.post("/{person_id}/shares", status_code=201)
def grant_share(
    person_id: int,
    body: ShareBody,
    session: Session = Depends(get_session),
    username: str = Depends(require_user),
):
    """把档案共享给指定用户（对方即可查看/排盘，不能删除或再共享）。"""
    access.assert_person(session, person_id, username, manage=True)
    target = body.username.strip()
    if target == username:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "不能共享给自己")
    if session.exec(select(User).where(User.username == target)).first() is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"用户 {target} 不存在")
    exists = session.exec(
        select(PersonShare).where(PersonShare.person_id == person_id, PersonShare.username == target)  # type: ignore[union-attr]
    ).first()
    if exists:
        return {"ok": True, "already": True}
    session.add(PersonShare(person_id=person_id, username=target))
    session.commit()
    return {"ok": True}


@router.delete("/{person_id}/shares/{target}")
def revoke_share(
    person_id: int,
    target: str,
    session: Session = Depends(get_session),
    username: str = Depends(require_user),
):
    access.assert_person(session, person_id, username, manage=True)
    row = session.exec(
        select(PersonShare).where(PersonShare.person_id == person_id, PersonShare.username == target)  # type: ignore[union-attr]
    ).first()
    if row:
        session.delete(row)
        session.commit()
    return {"ok": True}
