# 观澜 · 命理研究工作台

个人命理研究工具：八字排盘、紫微斗数、六爻 / 梅花 / 奇门占卜、姻缘合婚、择日、风水、人生 K 线，以及贯穿全站的「验证本」命中率追踪体系。

## 目录结构

```
├── docs/                  # 项目文档（策划书 / 技术草案 / 架构评估 / 视觉设计规范 / demo）
├── mingli/                # 应用本体
│   ├── backend/           # FastAPI：八字/黄历/六爻/梅花/奇门/飞星/合婚规则引擎 + AI 网关
│   │   └── app/
│   │       ├── api/       # 路由层（auth/charts/divination/verify/…）
│   │       ├── engines/   # 排盘引擎（bazi/qimen）
│   │       ├── services/  # 领域服务（daily/zeri/liuyao/meihua/fengshui/…）
│   │       ├── models.py  # SQLModel 表定义
│   │       └── security.py# 会话/CSRF/限流/角色
│   ├── frontend/          # Next.js 15：跃渊报告风设计系统，全站多端适配
│   │   ├── app/           # 页面（排盘/档案/今日/择日/姻缘/紫微/六爻/梅花/奇门/风水/K线/案例/搜索/手册/验证本/设置）
│   │   ├── components/    # 组件（Nav/BirthForm/UserAdmin/RecordVerify/…）
│   │   └── lib/           # api 客户端/i18n/坐标转换/动画原语
│   ├── deploy/            # 部署配置（网关 nginx 等）
│   ├── data/              # 本地数据（git 忽略：SQLite + 密钥）
│   └── docker-compose.yml # backend + frontend(+gateway)
└── README.md
```

## 快速开始（本地）

```bash
# 后端（:8000）
cd mingli/backend && pip install -r requirements.txt
python -m uvicorn app.main:app --port 8000

# 前端（:3000）
cd mingli/frontend && npm install
npm run build && npm run start     # 或 npm run dev
```

默认账号 `master / admin`（首次启动自动创建），登录后请在设置页管理用户。

## 部署（Docker，小内存服务器）

镜像在本地构建后传输加载，服务器只运行不构建：

```bash
docker build -t mingli/backend:latest mingli/backend
docker build -t mingli/frontend:latest --build-arg BACKEND_URL=http://backend:8000 mingli/frontend
docker save mingli/backend:latest mingli/frontend:latest | gzip > images.tar.gz
# scp 到服务器后：docker load < images.tar.gz && docker compose up -d
```

服务器侧要点：`data/.env` 放 `MINGLI_SECRET_KEY`；compose 项目 `.env` 放 CORS / Cookie 开关；数据库在 named volume `mingli-data`。
