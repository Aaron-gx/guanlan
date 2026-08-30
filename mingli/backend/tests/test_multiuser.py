# -*- coding: utf-8 -*-
"""多用户数据隔离与亲属共享检测：双账号视角隔离 / 共享授权 / 越权拦截 / admin 全量。"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.main import app
from app.db import engine
from app.models import User
from app.security import hash_password


@pytest.fixture(scope="module")
def second_user():
    """创建普通用户 user2（幂等；先确保建表）。"""
    from app.db import init_db

    init_db()
    with Session(engine) as s:
        if s.exec(select(User).where(User.username == "user2")).first() is None:
            s.add(User(username="user2", password_hash=hash_password("pass2"), role="user"))
            s.commit()
    return "user2", "pass2"


@pytest.fixture()
def client_master():
    with TestClient(app) as c:
        r = c.post("/api/auth/login", json={"username": "master", "password": "admin"})
        assert r.status_code == 200
        return c


@pytest.fixture()
def client_user2(second_user):
    with TestClient(app) as c:
        r = c.post("/api/auth/login", json={"username": second_user[0], "password": second_user[1]})
        assert r.status_code == 200
        return c


def test_isolation_and_sharing(client_master, client_user2):
    # 1) master 建档案（归属 master）
    r = client_master.post("/api/person", json={"name": "隔离测试甲", "gender": "male"})
    assert r.status_code == 201
    pid = r.json()["id"]

    # 2) user2 建自己的档案
    r = client_user2.post("/api/person", json={"name": "user2的家人", "gender": "female"})
    assert r.status_code == 201
    pid2 = r.json()["id"]

    # 3) 列表隔离：master 看得到全部（admin），user2 只看到自己的
    m_list = {p["name"] for p in client_master.get("/api/person").json()}
    u_list = {p["name"] for p in client_user2.get("/api/person").json()}
    assert "隔离测试甲" in m_list and "user2的家人" in m_list  # admin 全量
    assert "user2的家人" in u_list
    assert "隔离测试甲" not in u_list  # 未见 master 的档案

    # 4) 越权拦截：user2 直接取 master 档案 → 404（不泄露存在性）
    assert client_user2.get(f"/api/person/{pid}").status_code == 404
    assert client_user2.get(f"/api/chart/person/{pid}/all").status_code == 404
    assert client_user2.get(f"/api/daily/{pid}").status_code == 404
    assert client_user2.delete(f"/api/person/{pid}").status_code == 404
    # 命盘链路同样拦截：master 排盘后 user2 不可读
    r = client_master.post("/api/chart/bazi", json={
        "person_id": pid, "calendar_type": "solar",
        "year": 1990, "month": 5, "day": 15, "hour": 10, "gender": "male",
    })
    assert r.status_code == 201
    cid = r.json()["id"]
    assert client_user2.get(f"/api/chart/{cid}").status_code == 404
    assert client_user2.get(f"/api/kline/{cid}").status_code == 404

    # 5) 亲属共享：master 把档案共享给 user2
    assert client_user2.post(f"/api/person/{pid}/shares", json={"username": "user2"}).status_code == 404  # 非主人不能授权
    r = client_master.post(f"/api/person/{pid}/shares", json={"username": "user2"})
    assert r.status_code == 201
    # user2 现在可见、可排盘
    assert client_user2.get(f"/api/person/{pid}").status_code == 200
    assert client_user2.get(f"/api/chart/{cid}").status_code == 200
    assert client_user2.get(f"/api/kline/{cid}").status_code == 200
    assert "隔离测试甲" in {p["name"] for p in client_user2.get("/api/person").json()}
    # 共享 ≠ 可管理：user2 不能删/不能再授权
    assert client_user2.delete(f"/api/person/{pid}").status_code == 403
    assert client_user2.post(f"/api/person/{pid}/shares", json={"username": "master"}).status_code == 403

    # 6) 撤销共享：user2 立即失去可见性
    assert client_master.delete(f"/api/person/{pid}/shares/user2").status_code == 200
    assert client_user2.get(f"/api/person/{pid}").status_code == 404

    # 7) 共享给自己/不存在用户：400/404
    assert client_master.post(f"/api/person/{pid}/shares", json={"username": "master"}).status_code == 400
    assert client_master.post(f"/api/person/{pid}/shares", json={"username": "nobody"}).status_code == 404

    # 8) 搜索也隔离：user2 搜"隔离"无果，master 能搜到
    assert client_user2.get("/api/search?q=隔离").json()["persons"] == []
    assert any(p["name"] == "隔离测试甲" for p in client_master.get("/api/search?q=隔离").json()["persons"])

    # 9) 用户名列表（共享选择器数据源）：不含自己
    names = client_user2.get("/api/auth/usernames").json()["usernames"]
    assert "user2" not in names and "master" in names

    # 清理：软删两个测试档案
    client_master.delete(f"/api/person/{pid}")
    client_user2.delete(f"/api/person/{pid2}")


def test_person_owner_field(client_master):
    """创建的档案带归属；列表返回 is_owner 标记。"""
    r = client_master.post("/api/person", json={"name": "归属验证", "gender": "male"})
    pid = r.json()["id"]
    me = client_master.get("/api/person").json()
    row = next(p for p in me if p["id"] == pid)
    assert row["owner_username"] == "master" and row["is_owner"] is True
    client_master.delete(f"/api/person/{pid}")


def test_share_all_mode(client_master, client_user2):
    """「全部档案」模式：一次授权覆盖全部（含新建）；设置页聚合端点；撤销即失效。"""
    # master 建一个档案
    r = client_master.post("/api/person", json={"name": "全量共享甲", "gender": "male"})
    pid = r.json()["id"]

    # 授权「全部档案」
    assert client_master.post("/api/share/all", json={"username": "user2"}).status_code == 201
    # user2 可见 master 的档案
    names = {p["name"] for p in client_user2.get("/api/person").json()}
    assert "全量共享甲" in names

    # master 再新建档案 → user2 自动可见（全部 = 含未来）
    r = client_master.post("/api/person", json={"name": "全量共享乙", "gender": "female"})
    pid2 = r.json()["id"]
    names = {p["name"] for p in client_user2.get("/api/person").json()}
    assert "全量共享乙" in names

    # 设置聚合端点：grantees 状态正确
    st = client_master.get("/api/share/settings").json()
    g = next(g for g in st["grantees"] if g["username"] == "user2")
    assert g["all"] is True and g["person_ids"] == []

    # 撤销全部 → user2 立即不可见
    assert client_master.delete("/api/share/all/user2").status_code == 200
    names = {p["name"] for p in client_user2.get("/api/person").json()}
    assert "全量共享甲" not in names and "全量共享乙" not in names

    # 切换语义：自选 → 全部时，自选记录被清（状态唯一）
    assert client_master.post(f"/api/person/{pid}/shares", json={"username": "user2"}).status_code == 201
    assert client_master.post("/api/share/all", json={"username": "user2"}).status_code == 201
    st = client_master.get("/api/share/settings").json()
    g = next(g for g in st["grantees"] if g["username"] == "user2")
    assert g["all"] is True and g["person_ids"] == []

    client_master.delete("/api/share/all/user2")
    client_master.delete(f"/api/person/{pid}")
    client_master.delete(f"/api/person/{pid2}")


def test_primary_person(client_master, client_user2):
    """主档案（本人）：owner 设置、列表置顶标记、非主人不可设。"""
    r = client_master.post("/api/person", json={"name": "主档测试", "gender": "male"})
    pid = r.json()["id"]

    # 非主人不能设（user2 对该档案不可见 → 404）
    assert client_user2.post(f"/api/person/{pid}/set-primary").status_code == 404

    assert client_master.post(f"/api/person/{pid}/set-primary").status_code == 200
    lst = client_master.get("/api/person").json()
    primary_rows = [p for p in lst if p["is_primary"]]
    assert len(primary_rows) == 1 and primary_rows[0]["id"] == pid
    assert lst[0]["id"] == pid  # 置顶

    # 每个用户独立的主档设置：user2 的列表不受 master 设置影响
    u2_list = client_user2.get("/api/person").json()
    assert all(not p["is_primary"] for p in u2_list if p["id"] == pid) or all(
        p["id"] != pid for p in u2_list
    )
    client_master.delete(f"/api/person/{pid}")


def test_liuyao_values_method(client):
    """六爻现摇硬币：values 模式按给定六次合计装卦。"""
    r = client.post("/api/liuyao/qigua", json={
        "method": "values", "question": "test", "values": [7, 8, 7, 7, 8, 9],
    })
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["source"] == "现摇硬币（六次亲手摇）"
    assert d["装卦"]["本卦"]["卦名"] == "离为火"
    assert d["动爻"] == ["上爻"]  # 第六次 9 = 老阳动
    # 非法 values 退回随机硬币，不报错
    r2 = client.post("/api/liuyao/qigua", json={"method": "values", "question": "x", "values": [1, 2, 3]})
    assert r2.status_code == 200 and "硬币" in r2.json()["source"]
