# -*- coding: utf-8 -*-
"""多用户数据隔离与亲属共享的访问控制。

规则：
- admin 角色可见全部档案（实例管理员）；
- 普通用户可见：自己创建的档案（owner_username）+ 被显式共享给自己的档案（PersonShare）；
- 共享 = 可访问（排盘/查看/基于该档案使用各功能），删除与共享管理仍限 owner/admin；
- 所有按人物/命盘取数的端点统一走本模块断言，避免遗漏越权口子。
"""
from __future__ import annotations

from fastapi import HTTPException, status
from sqlmodel import Session, select

from ..models import Chart, Person, PersonShare, ShareAll, User


def get_role(session: Session, username: str) -> str:
    u = session.exec(select(User).where(User.username == username)).first()
    return u.role if u else "user"


def is_admin(session: Session, username: str) -> bool:
    return get_role(session, username) == "admin"


def _shared_person_ids(session: Session, username: str) -> set[int]:
    rows = session.exec(select(PersonShare.person_id).where(PersonShare.username == username)).all()  # type: ignore[union-attr]
    return set(rows)


def _share_all_owners(session: Session, username: str) -> set[str]:
    """对 username 开了「全部档案」共享的主人集合。"""
    rows = session.exec(select(ShareAll.owner_username).where(ShareAll.username == username)).all()  # type: ignore[union-attr]
    return set(rows)


def can_read_person(session: Session, person: Person, username: str) -> bool:
    if is_admin(session, username):
        return True
    if person.owner_username == username:
        return True
    if person.id in _shared_person_ids(session, username) if person.id is not None else False:
        return True
    # 全部档案共享：档案主人对该用户开过 share-all
    if person.owner_username and person.owner_username in _share_all_owners(session, username):
        return True
    return False


def can_manage_person(session: Session, person: Person, username: str) -> bool:
    """删除 / 改共享 / 改归属：仅 owner 或 admin。"""
    return is_admin(session, username) or person.owner_username == username


def assert_person(session: Session, person_id: int, username: str, *, manage: bool = False) -> Person:
    """读取档案并校验访问权。不可见一律 404（不泄露存在性）；可见但无管理权（删除/共享）才 403。"""
    person = session.get(Person, person_id)
    if person is None or person.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "档案不存在")
    if not can_read_person(session, person, username):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "档案不存在")
    if manage and not can_manage_person(session, person, username):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "仅档案主人可执行此操作")
    return person


def assert_chart(session: Session, chart_id: int, username: str) -> Chart:
    """读取命盘并校验其所属档案的访问权。"""
    chart = session.get(Chart, chart_id)
    if chart is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "命盘不存在")
    assert_person(session, chart.person_id, username)
    return chart


def readable_person_filter(session: Session, username: str):
    """列表查询过滤器：admin 返回 None（不过滤），否则返回可见 person_id 集合。"""
    if is_admin(session, username):
        return None
    ids = _shared_person_ids(session, username)
    return ids
