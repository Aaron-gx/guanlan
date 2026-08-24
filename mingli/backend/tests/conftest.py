"""测试夹具：临时数据目录（隔离真实库）+ 已登录 TestClient + 标准八字盘。"""
from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path

# 任何 app 导入前指定临时数据目录（config 在导入期读取该环境变量）
_TMP_DIR = tempfile.mkdtemp(prefix="mingli-test-")
os.environ["MINGLI_DATA_DIR"] = _TMP_DIR

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:  # lifespan → init_db（建表+管理员+案例种子）
        r = c.post("/api/auth/login", json={"username": "master", "password": "admin"})
        assert r.status_code == 200, r.text
        yield c


@pytest.fixture(scope="session")
def bazi_chart_id(client):
    """1990-05-15 10:00 男（跃渊标准回归盘：庚午/辛巳/庚辰/辛巳，首运壬午起 1997）。"""
    r = client.post("/api/person", json={"name": "测试甲", "gender": "male"})
    assert r.status_code == 201, r.text
    person_id = r.json()["id"]
    r = client.post("/api/chart/bazi", json={
        "person_id": person_id,
        "calendar_type": "solar",
        "year": 1990, "month": 5, "day": 15, "hour": 10, "minute": 0,
        "gender": "male",
    })
    assert r.status_code == 201, r.text
    return r.json()["id"]
