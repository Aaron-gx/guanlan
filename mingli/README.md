# 命理工作台（mingli）

个人命理研究工作台 · 山医命相卜一体化。以跃渊八字引擎为核心，覆盖 P0–P4 全部体系。数据全部存本地 SQLite。

对应文档（仓库上级目录）：《命理系统项目策划书》v0.2、《P0 技术设计草案》、《架构评估与修正建议》。

## 功能总览

| 页面 | 体系 | 引擎/数据源 | 状态 |
|---|---|---|---|
| 排盘 `/` | 八字（命） | 跃渊 vendor（lunar-python，确定性） | ✅ 规则报告离线秒出 |
| 排盘 `/chart/[id]` | AI 深读 | 云端 LLM（跃渊协议，设置页配 Key） | ✅ 预测自动锁入验证本；打印/存 PDF |
| 今日 `/daily` | 黄历+运气+流注（医） | lunar-python 黄历 + 五运六气 + 子午流注 | ✅ |
| 紫微 `/ziwei` | 紫微斗数（命） | iztro（MIT，时间复用后端真太阳时口径） | ✅ 十二宫盘+存档 |
| 六爻 `/liuyao` | 六爻占卜（卜） | 自研起卦（硬币/时间/报数，确定性）+ 京房纳甲装卦（六亲/世应/六兽/伏神/旬空/月破）+ AI 解卦 | ✅ |
| 合婚 `/heming` | 八字合婚 | 月老知识库协议 + 云端 AI 六维合参 | ✅ |
| 验证本 `/verify` | 预注册方法论 | Phase A 锁定 + 四态裁决（命中/部分/未命中/未知） | ✅ |
| 风水 `/fengshui` | 相 | MapLibre 圈地 + opentopodata 高程峦头粗筛 + 玄空飞星 | ✅ |
| 设置 `/settings` | — | 云端 AI 密钥管理（Key 只存本地） | ✅ |

## 架构

```
Browser ─ Next.js 15 (:3000，/api 同源代理) ─ FastAPI (:8000) ─ SQLite (data/mingli.db)
                                          ├ 跃渊引擎 vendor（bazi_engine + mingli_rules，lunar-python）
                                          ├ AI Gateway（深读/合婚/解卦，跃渊协议 prompt + 审计）
                                          └ 规则服务（黄历/五运六气/子午流注/六爻/飞星/峦头）
```

- 前端只采集与渲染，**不排盘**；八字唯一口径 = 后端 lunar-python；
- `TimeNormalizationService`：公历/农历/闰月（显式校验）/经度真太阳时/均时差/跨日警告；
- 标准盘面外壳：`input_raw` / `input_normalized` / `chart` / `warnings` / 版本链（引擎/口径/schema）；
- 轻规则报告（离线三件套+）：调候 120 格、旺衰四项粗筛、月令定格、五行生活参考；深度判断显式标「需 AI 深读」（P1 接 AI Gateway）；
- 最小安全：bcrypt 密码、HMAC 会话 Cookie、CSRF 同源校验、登录限流、业务接口全鉴权、人物软删除。

## 本地开发

```bash
# 后端（:8000）
cd backend
pip install -r requirements.txt
python -m alembic upgrade head     # 建表
python run.py                      # 或 uvicorn app.main:app --port 8000

# 前端（:3000，/api 自动代理到 8000）
cd frontend
npm install
npm run dev
```

**初始密码**：用户名 `master`，密码取环境变量 `MINGLI_ADMIN_PASSWORD`，未设置时回退为 `admin`（公网部署前务必设置强密码）。密钥存 `data/.env`，勿入库。

## 测试

```bash
cd backend && python -m pytest tests/ -q
```

- `test_engine.py`：排盘回归（1990-05-15 男 → 庚午 辛巳 庚辰 辛巳，与跃渊标准命例逐字对照；大运顺逆；生克硬规则）；
- `test_time_norm.py`：真太阳时（深圳 -23.6+3.8 分）、跨日边界、闰月存在性。

## Docker 部署（单机）

```bash
docker compose up -d --build
# http://localhost:3000
```

数据卷：`mingli-data`（SQLite+env）、`mingli-backup`（备份）。公网部署时前置 Caddy/Nginx HTTPS，并把 Cookie `secure` 打开。

## 目录

```
backend/
  app/
    api/          # auth/time/person/chart/reading/ai/verify/misc 路由
    services/     # time_norm、rule_reading、ai_gateway、daily(黄历)、liuyao、medical(五运六气/子午流注)、fengshui(飞星/峦头)
    engines/bazi/ # 跃渊引擎 vendor（MIT，勿改逻辑）+ adapter（标准盘面外壳）
  alembic/        # 迁移（12 张表）
  tests/          # 20 个确定性回归
  cities.json     # 31省335市经度表（源自 metisziwei，MIT）
frontend/
  tokens.css      # 设计系统（跃渊：米白+墨绿+五行五色）
  app/            # 10 个页面（登录/首页/工作台/今日/紫微/六爻/合婚/验证本/风水/设置）
  components/     # FourPillars / WuxingMeter / DayunTimeline / RuleReport / BirthForm / Nav
  lib/gsap.ts     # 三个动效原语（reveal/pillar/meter），reduced-motion 降级
```

## 边界声明

规则报告仅供传统命理文化研究与自我观察参考，不构成医疗、法律、投资建议；不做宿命断语。AI 深读按跃渊协议产生（证据分级、不确定度、SAFE 红线），预测需经「验证本」后验裁决，结论是验证出来的，不是算出来的。
