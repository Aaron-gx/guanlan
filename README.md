<div align="center">
  <img src="mingli/frontend/public/logo-256.png" width="132" alt="观澜" />
  <h1>观澜</h1>
  <p><strong>个人命理研究工作台</strong><br />
  八字 · 紫微 · 六爻 · 梅花 · 奇门 · 合婚 · 择日 · 风水 · 人生 K 线</p>
  <p>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-1e3a34?style=flat-square" alt="License" /></a>
    <img src="https://img.shields.io/badge/Python-3.11%2B-2f6d9e?style=flat-square" alt="Python" />
    <img src="https://img.shields.io/badge/Next.js-15-2a2a28?style=flat-square" alt="Next.js" />
    <img src="https://img.shields.io/badge/tests-223%20passed-3e7a4f?style=flat-square" alt="Tests" />
  </p>
</div>

---

> **📦 项目已归档（2026-11-28）**
> 观澜停止维护，仓库以 `v1.0.0` 定版转为归档状态。代码与文档保持完整可用，想继续开发请自行 fork。部署前请先通读「已知问题」与 `docs/上线前安全审查报告.md`。

全部排盘由本地引擎计算，数据存在本机 SQLite，不设云端账户；AI 深读用你自己配的 Key，不配也能用。

这里不做「命中注定」式的断语。每一个 AI 预测在生成瞬间就被锁进验证本，事后按命中 / 部分命中 / 未命中 / 未知四态裁决。**结论是验证出来的，不是算出来的** —— 这是整个项目的主线。

## 功能

按「山医命相卜」分，外加研究侧的几个系统。

| 分类 | 内容 |
|---|---|
| **命** | 八字排盘（真太阳时口径）· 紫微斗数 · 人生 K 线 |
| **卜** | 六爻（京房纳甲完整装卦）· 梅花易数 · 奇门遁甲 |
| **相** | 风水：地图圈地峦头粗筛 + 玄空飞星 |
| **医** | 五运六气 · 子午流注（今日页） |
| **择吉** | 黄历宜忌 · 建除十二神 · 六类事项择日推荐 |
| **姻缘** | 八字合婚 · 生肖配对 · 桃花运 · 99 支姻缘签 |
| **研究** | 验证本 · 名人案例库 · 全局搜索 |

几处值得单独说的：

**八字工作台** — 四柱（天干地支 / 十神 / 藏干 / 纳音 / 旬空）→ 五行分布 → 旺衰四项粗筛 → 神煞 → 大运时间轴 → 轻规则报告（调候 120 格、月令定格）→ AI 深读。滚动仪式感动效，支持打印存 PDF。

**人生 K 线** — 把流年运势量化为 OHLC 蜡烛图，纯 SVG 手绘，零图表库依赖。三种粒度：流年 1–100 岁、流月 36 点、流日 61 天，带 MA5 / MA10 / EMA10、金叉死叉标记与趋势信号。评分口径 `kline-v1` 全程确定性、零随机，流年按立春界换年。AI 深批支持四路 Agent 并发；也支持「无 API 模式」——生成完整提示词，你拿去任意外部 AI 跑，把 JSON 粘回来走同一套校验管线。

**六爻** — 起卦后按京房纳甲完整装卦：纳甲干支、八宫世应、六亲（缺则自动装伏神）、六兽、旬空月破暗动、六冲六合，再按所问之事匹配用神。

**奇门遁甲** — 时家奇门中转盘法，119 项回归测试钉住。

## 规则层与 AI 层

这是设计上的硬约束，不是实现细节。

凡是规则引擎能离线秒出的内容——排盘、调候、旺衰、黄历、择日、K 线评分——一律本地确定性计算，不经过 AI，同一输入永远同一结果。凡是需要深度判断的内容——格局成败、病药、应期——界面上必须挂显眼的「需 AI 深读」标签。

两条线在视觉上分离，避免把规则输出误读成深度结论，也避免把 AI 输出当成排盘结果。

时间口径统一收在后端的 `TimeNormalizationService`：公历 / 农历、闰月存在性显式校验、经度真太阳时、均时差、跨日警告。前端只采集与渲染，不排盘，全站只有一份口径。

## 技术栈

后端 FastAPI + SQLModel + SQLite，排盘核心 vendor 了 lunar-python（MIT，不改其逻辑）。前端 Next.js 15 + Tailwind，K 线、分享海报、动效全部手写，除动效库外没有重型依赖。

```
Browser ─ Next.js 15 (:3000，/api 同源代理) ─ FastAPI (:8000) ─ SQLite (data/mingli.db)
                                          ├ 跃渊引擎 vendor（bazi_engine + mingli_rules）
                                          ├ AI Gateway（深读 / 合婚 / 解卦 / K 线深批）
                                          └ 规则服务（黄历 / 五运六气 / 子午流注 / 六爻 / 飞星 / 峦头）
```

```
├── docs/                  # 策划书 / 技术草案 / 架构评估 / 视觉设计规范 / 安全审查 / demo
├── mingli/
│   ├── backend/           # FastAPI
│   │   └── app/
│   │       ├── api/       # 路由层（auth / charts / divination / verify / …）
│   │       ├── engines/   # 排盘引擎（bazi / qimen）
│   │       ├── services/  # 领域服务（daily / zeri / liuyao / meihua / fengshui / …）
│   │       ├── prompts/   # Prompt 资产（md + 元数据头）
│   │       ├── data/      # 名人案例种子
│   │       └── security.py
│   ├── frontend/          # Next.js 15
│   │   ├── app/           # 20 个页面
│   │   ├── components/
│   │   └── lib/
│   ├── deploy/            # 网关 nginx 模板（部署前替换占位符）
│   └── docker-compose.yml
└── LICENSE
```

## 快速开始

```bash
# 后端 :8000
cd mingli/backend
pip install -r requirements.txt
python -m alembic upgrade head
python run.py

# 前端 :3000（/api 自动代理到 8000）
cd mingli/frontend
npm install
npm run dev
```

默认账号 `master`，密码取环境变量 `MINGLI_ADMIN_PASSWORD`（未设置时回退为 `admin`，见「已知问题」）。首次启动会在 `data/.env` 生成会话密钥。

## 部署

小内存服务器推荐本地构建镜像后传上去，服务器只运行不构建：

```bash
docker build -t mingli/backend:latest mingli/backend
docker build -t mingli/frontend:latest --build-arg BACKEND_URL=http://backend:8000 mingli/frontend
docker save mingli/backend:latest mingli/frontend:latest | gzip > images.tar.gz
# scp 到服务器后：docker load < images.tar.gz && docker compose up -d
```

`data/.env` 放 `MINGLI_SECRET_KEY` 与 `MINGLI_ADMIN_PASSWORD`，数据库在 named volume `mingli-data`。网关配置 `mingli/deploy/gateway/nginx.conf` 里的 `__DOMAIN__` / `__SERVER_IP__` 是占位符，部署前替换为实际值。

`mingli/dist/`（镜像包）与 `mingli/data/`（库与密钥）都不入库，单独传输。

## 测试

```bash
cd mingli/backend && python -m pytest tests/ -q     # 223 passed
```

回归重点在确定性：标准命例逐字对照（1990-05-15 男 → 庚午 辛巳 庚辰 辛巳）、大运顺逆、真太阳时与跨日边界、奇门 119 项局式。

## 设计语言

跃渊报告风：米白底 + 墨绿主色 + 五行五色。三条规则贯穿全站。

一是**五行即色彩**，干支、藏干、纳音、五行标签的颜色必须对应其五行归属，不用五行色做无关装饰。二是**喜用与忌神不做红绿对立**，喜用墨绿强调，忌神中性灰弱化，不用红色标「忌」，避免被读成吉凶评判。三是规则层与 AI 层视觉分离，见上文。

字体 `Noto Serif SC` 展示 + `Noto Sans SC` 正文。动效只有三个原语（reveal / pillar / meter），并遵循 `prefers-reduced-motion` 降级。

## 第三方组件

| 组件 | 用途 | 许可证 |
|---|---|---|
| [lunar-python](https://github.com/6tail/lunar-python) | 八字核心历法（vendor 至 `backend/app/engines/bazi/`） | MIT |
| [iztro](https://github.com/SylarLong/iztro) | 紫微斗数排盘 | MIT |
| metisziwei | 31 省 335 市经度表（`backend/cities.json`） | MIT |
| life-kline | 人生 K 线架构与 25 例名人案例种子 | MIT |
| [MapLibre GL JS](https://maplibre.org/) | 风水页地图渲染 | BSD-3-Clause |
| [opentopodata](https://www.opentopodata.org/) | 高程查询（峦头粗筛） | 外部服务 |

vendored 代码遵循其原始许可证，以原项目为准。

## 已知问题

- **管理员密码默认兜底为 `admin`**。`backend/app/config.py` 的 `INIT_ADMIN_PASSWORD` 在未设置 `MINGLI_ADMIN_PASSWORD` 时回退为 `admin`；`ensure_admin` 仅在账号不存在时创建，因此携带开发期旧库上线时，弱密码不会被环境变量覆盖。公网部署前请设置强密码并确认库中账号已更新。详见 `docs/上线前安全审查报告.md`（H1）。
- `docs/上线前安全审查报告.md` 列出的其余中低危项尚未全部处理，公网部署前建议通读。

## 边界

规则报告与 AI 解读仅供传统命理文化研究与自我观察参考，不构成医疗、法律、投资建议。预测按预注册研究性质生成，需经验证本后验裁决。

## 许可证

[MIT](LICENSE) © 2026 Aaron-gx
