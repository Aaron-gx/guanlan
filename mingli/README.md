# 命理工作台（mingli）

个人命理研究工作台 · 山医命相卜一体化。以跃渊八字引擎为核心，数据全部存本地 SQLite。

对应文档（仓库上级目录 `docs/`）：《命理系统项目策划书》v0.2、《P0 技术设计草案》、《架构评估与修正建议》、《视觉设计规范》。

## 功能总览

| 页面 | 体系 | 引擎 / 数据源 |
|---|---|---|
| 登录 `/login` | — | 账号密码（bcrypt + HMAC 会话 Cookie） |
| 排盘 `/` | 八字（命） | 跃渊 vendor（lunar-python，确定性） |
| 档案 `/profile` | — | 人物档案管理（软删除，出生信息快照） |
| 工作台 `/chart/[id]` | 八字深读 | 规则报告离线秒出 + 云端 LLM 深读 |
| 今日 `/daily` | 黄历 + 运气 + 流注（医） | lunar-python 黄历 + 五运六气 + 子午流注 |
| 紫微 `/ziwei` | 紫微斗数（命） | iztro（MIT，时间复用后端真太阳时口径） |
| 六爻 `/liuyao` | 六爻（卜） | 自研起卦 + 京房纳甲装卦（六亲/世应/六兽/伏神/旬空/月破） |
| 梅花 `/meihua` | 梅花易数（卜） | 时间 / 报数起卦 + 体用生克 |
| 奇门 `/qimen` | 奇门遁甲（卜） | vendor 引擎（时家中转盘法，119 项回归） |
| 姻缘 `/heming` | 姻缘 | 八字合婚 / 生肖配对 / 桃花运 / 99 支姻缘签 |
| 择日 `/zeri` | 择吉 | 建除十二神 + 十二时辰黄黑道 + 六类事项推荐 |
| K线 `/kline` | 人生 K 线 | `kline-v1` 确定性口径 + AI 深批（支持无 API 模式） |
| 案例 `/cases` | 名人案例库 | 25 例种子（人物/公司/AI产品/币种/时代）+ 相似度对比 |
| 验证本 `/verify` | 研究 | 预注册锁定 + 四态裁决（命中/部分/未命中/未知） |
| 风水 `/fengshui` | 相 | MapLibre 圈地 + opentopodata 高程峦头粗筛 + 玄空飞星 |
| 手册 `/guide` · 搜索 `/search` · 隐私 `/privacy` · 设置 `/settings` | — | 使用手册 / 全局搜索 / 声明承载页 / 亲属共享与 AI 配置 |

## 架构

```
Browser ─ Next.js 15 (:3000，/api 同源代理) ─ FastAPI (:8000) ─ SQLite (data/mingli.db)
                                          ├ 跃渊引擎 vendor（bazi_engine + mingli_rules，lunar-python）
                                          ├ AI Gateway（深读/合婚/解卦/K线深批，协议 prompt + 审计）
                                          └ 规则服务（黄历/五运六气/子午流注/六爻/飞星/峦头）
```

- 前端只采集与渲染，**不排盘**；八字唯一口径 = 后端 lunar-python；
- `TimeNormalizationService`：公历/农历/闰月（显式校验）/经度真太阳时/均时差/跨日警告；
- 标准盘面外壳：`input_raw` / `input_normalized` / `chart` / `warnings` / 版本链（引擎/口径/schema）；
- 规则层与 AI 层视觉分离：规则引擎可离线秒出的内容本地确定性计算，深度判断显式标「需 AI 深读」；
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
cd backend && python -m pytest tests/ -q     # 223 passed
```

- `test_engine.py`：排盘回归（1990-05-15 男 → 庚午 辛巳 庚辰 辛巳，与跃渊标准命例逐字对照；大运顺逆；生克硬规则）；
- `test_time_norm.py`：真太阳时（深圳 -23.6+3.8 分）、跨日边界、闰月存在性；
- `test_qimen.py`：奇门局式回归（119 项）。

## Docker 部署（单机）

```bash
docker compose up -d --build
# http://localhost:3000
```

数据卷：`mingli-data`（SQLite+env）、`mingli-backup`（备份）。公网部署时前置 Caddy/Nginx HTTPS 并把 Cookie `secure` 打开；网关模板见 `deploy/gateway/nginx.conf`（`__DOMAIN__` / `__SERVER_IP__` 为占位符）。

## 目录

```
backend/
  app/
    api/          # auth/time/person/chart/reading/ai/verify/misc 路由
    services/     # time_norm、rule_reading、ai_gateway、daily(黄历)、liuyao、medical(五运六气/子午流注)、fengshui(飞星/峦头)
    engines/bazi/ # 跃渊引擎 vendor（MIT，勿改逻辑）+ adapter（标准盘面外壳）
    prompts/      # Prompt 资产（md + 元数据头）
    data/         # 名人案例种子（celebrity_cases.json）+ 签文库（fortune_sticks.json）
  alembic/        # 迁移（7 个版本，15 张表）
  tests/          # 223 项确定性回归
  cities.json     # 31省335市经度表（源自 metisziwei，MIT）
frontend/
  tokens.css      # 设计系统（跃渊：米白+墨绿+五行五色）
  app/            # 20 个页面
  components/     # FourPillars / WuxingMeter / DayunTimeline / RuleReport / KLineChart / Nav …
  lib/            # api 客户端 / sse / ma(技术指标) / i18n / poster(分享海报) / gsap 动效原语
```

## 边界声明

规则报告仅供传统命理文化研究与自我观察参考，不构成医疗、法律、投资建议；不做宿命断语。AI 深读按跃渊协议产生（证据分级、不确定度、SAFE 红线），预测需经「验证本」后验裁决，结论是验证出来的，不是算出来的。
