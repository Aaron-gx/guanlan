# -*- coding: utf-8 -*-
"""亲属共享设置（集中管理）：按"人"授权 —— 全部档案 / 自选档案 两种模式。

数据来源：ShareAll（全部档案）+ PersonShare（自选档案）。
切换为「全部」时清除该用户的自选记录，避免两套状态并存。
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlmodel import Session, select

from ..db import get_session
from ..models import Person, PersonShare, ShareAll, User
from ..security import require_user

router = APIRouter(prefix="/share", tags=["share"])


@router.get("/settings")
def share_settings(session: Session = Depends(get_session), username: str = Depends(require_user)):
    """共享管理总览：其他用户名单 + 我的档案清单 + 每个用户的授权状态。"""
    usernames = [
        u for u in session.exec(select(User.username).order_by(User.id)).all()  # type: ignore[union-attr]
        if u != username
    ]
    persons = session.exec(
        select(Person.id, Person.name)
        .where(Person.owner_username == username, Person.deleted_at.is_(None))  # type: ignore[union-attr]
        .order_by(Person.id)
    ).all()

    all_rows = session.exec(select(ShareAll).where(ShareAll.owner_username == username)).all()  # type: ignore[union-attr]
    all_map = {r.username for r in all_rows}
    partial_rows = session.exec(
        select(PersonShare).join(Person, PersonShare.person_id == Person.id).where(  # type: ignore[union-attr]
            Person.owner_username == username
        )
    ).all()
    partial_map: dict[str, list[int]] = {}
    for r in partial_rows:
        partial_map.setdefault(r.username, []).append(r.person_id)

    grantees = [
        {"username": u, "all": u in all_map, "person_ids": partial_map.get(u, [])}
        for u in usernames
    ]
    return {"usernames": usernames, "persons": [{"id": p.id, "name": p.name} for p in persons], "grantees": grantees}


class ShareAllBody(BaseModel):
    username: str


@router.post("/all", status_code=201)
def grant_share_all(body: ShareAllBody, session: Session = Depends(get_session), username: str = Depends(require_user)):
    """授权「全部档案」：我名下当前与未来的档案对对方可见。"""
    target = body.username.strip()
    if target == username:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "不能共享给自己")
    if session.exec(select(User).where(User.username == target)).first() is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"用户 {target} 不存在")
    if session.exec(
        select(ShareAll).where(ShareAll.owner_username == username, ShareAll.username == target)  # type: ignore[union-attr]
    ).first() is None:
        session.add(ShareAll(owner_username=username, username=target))
    # 切到全部模式：清除该用户的自选记录，状态唯一
    for r in session.exec(
        select(PersonShare).join(Person, PersonShare.person_id == Person.id).where(  # type: ignore[union-attr]
            Person.owner_username == username, PersonShare.username == target
        )
    ).all():
        session.delete(r)
    session.commit()
    return {"ok": True}


@router.delete("/all/{target}")
def revoke_share_all(target: str, session: Session = Depends(get_session), username: str = Depends(require_user)):
    row = session.exec(
        select(ShareAll).where(ShareAll.owner_username == username, ShareAll.username == target)  # type: ignore[union-attr]
    ).first()
    if row:
        session.delete(row)
        session.commit()
    return {"ok": True}
