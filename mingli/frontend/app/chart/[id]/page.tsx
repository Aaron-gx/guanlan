"use client";

import { useEffect, useState, use } from "react";
import Link from "next/link";
import { api, ApiError, BaziChart, RuleReading } from "@/lib/api";
import { usePillarReveal, useScrollRitual } from "@/lib/gsap";
import { formatCnDateTime, formatCnDate } from "@/lib/format";
import { ganWx } from "@/components/wuxing";
import FourPillars from "@/components/FourPillars";
import WuxingMeter from "@/components/WuxingMeter";
import DayunTimeline from "@/components/DayunTimeline";
import RuleReport from "@/components/RuleReport";

interface AiReading {
  summary?: { core?: string; daymaster?: string; pattern?: string; yongshen?: string; uncertainty_reason?: string };
  uncertainty?: string;
  routes?: { name: string; verdict: string; evidence: string; discriminate_year?: number }[];
  domains?: Record<string, string>;
  predictions?: { window?: string; theme?: string; discriminate_year?: number; falsifier?: string }[];
  evidence?: { claim: string; grade: string; basis: string }[];
  warnings?: string[];
  disclaimer?: string;
}

export default function ChartPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const heroRef = usePillarReveal<HTMLDivElement>([id]);
  const scrollRef = useScrollRitual<HTMLDivElement>([id]);
  const [chart, setChart] = useState<BaziChart | null>(null);
  const [reading, setReading] = useState<RuleReading | null>(null);
  const [ai, setAi] = useState<AiReading | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiErr, setAiErr] = useState("");
  const [focus, setFocus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get<BaziChart>(`/api/chart/${id}`)
      .then((c) => {
        setChart(c);
        // 轻规则报告仅八字盘适用（紫微等 custom chart 结构不同）
        if (c.system !== "bazi") return null;
        return api.post<RuleReading>("/api/reading/rule", { chart_id: c.id });
      })
      .then((r) => setReading(r))
      .catch((e) => setError(String(e instanceof Error ? e.message : e)));
  }, [id]);

  async function deepRead() {
    if (!chart) return;
    setAiBusy(true);
    setAiErr("");
    try {
      const r = await api.post<AiReading>("/api/reading/ai", { chart_id: chart.id, focus });
      setAi(r);
    } catch (e) {
      setAiErr(e instanceof ApiError ? e.message : String(e));
    } finally {
      setAiBusy(false);
    }
  }

  if (error) {
    return (
      <main className="max-w-[1180px] 2xl:max-w-[1320px] mx-auto px-[var(--space-md)] md:px-[28px] py-[var(--space-2xl)]">
        <div className="alert" role="alert">
          读取命盘失败：{error}
          <Link href="/" className="block mt-[var(--space-xs)] underline">← 返回</Link>
        </div>
      </main>
    );
  }

  if (!chart) {
    return (
      <main className="max-w-[1180px] 2xl:max-w-[1320px] mx-auto px-[var(--space-md)] md:px-[28px] py-[var(--space-2xl)]">
        <p className="text-[0.875rem] text-[var(--ink-light)]">排盘读取中…</p>
      </main>
    );
  }

  // 非八字盘（紫微等 custom chart）：本工作台只展示八字盘，给出指引而非报错
  if (chart.system !== "bazi") {
    return (
      <main className="max-w-[1180px] 2xl:max-w-[1320px] mx-auto px-[var(--space-md)] md:px-[28px] py-[var(--space-2xl)]">
        <div className="alert">
          这张是 {chart.engine_name || chart.system} 盘（{chart.system}），八字工作台只展示八字命盘。
          请到对应体系页查看：
          {chart.system === "ziwei" && (
            <Link href="/ziwei" className="block mt-[var(--space-xs)] no-underline" style={{ color: "var(--brand)" }}>
              前往紫微斗数 →
            </Link>
          )}
          <Link href="/" className="block mt-[var(--space-xs)] no-underline" style={{ color: "var(--brand)" }}>
            ← 返回首页（我的命盘）
          </Link>
        </div>
      </main>
    );
  }

  if (!reading) {
    return (
      <main className="max-w-[1180px] 2xl:max-w-[1320px] mx-auto px-[var(--space-md)] md:px-[28px] py-[var(--space-2xl)]">
        <p className="text-[0.875rem] text-[var(--ink-light)]">排盘读取中…</p>
      </main>
    );
  }

  const c = chart.chart;
  const genderLabel = chart.input_raw.gender === "female" ? "坤造" : "乾造";
  const n = chart.input_normalized;
  const raw = chart.input_raw;
  const birthYear = Number(String(n.true_solar_datetime).slice(0, 4));
  const qiyun = c.起运;
  const rizhuNote = `日主 ${reading.wangshuai.日主}（${reading.wangshuai.日主五行}）生于${c.四柱.月[1]}月，月令${reading.wangshuai.月令地势}，旺衰四项粗筛暂判「${reading.wangshuai.tendency}」— 详见旁栏「旺衰倾向」。此为粗筛结论，非最终定论。`;
  const origInput = `${raw.calendar_type === "lunar" ? "农历" : "公历"} ${raw.year}-${String(raw.month).padStart(2, "0")}-${String(raw.day).padStart(2, "0")} ${String(raw.hour).padStart(2, "0")}:${String(raw.minute).padStart(2, "0")}`;

  const scrollToReport = () => document.getElementById("report")?.scrollIntoView({ behavior: "smooth" });

  return (
    <div ref={scrollRef}>
      <main className="max-w-[1180px] 2xl:max-w-[1320px] mx-auto px-[var(--space-md)] md:px-[28px] pt-[32px] pb-[80px]">
        {/* ── 工作台头（demo .wb-top） ─────────────── */}
        <header ref={heroRef} className="flex justify-between items-start mb-[20px] flex-wrap gap-[12px]">
          <div>
            <div className="flex items-baseline gap-[12px] flex-wrap">
              <h1 className="!text-[1.5rem]">{chart.person?.name ?? "命盘"} · {genderLabel}</h1>
              <span className="tag">{chart.engine_name} {chart.engine_version}</span>
            </div>
            <div className="flex gap-[8px] mt-[8px] flex-wrap">
              <span className="tag">{formatCnDateTime(String(n.true_solar_datetime))}（真太阳时）</span>
              {n.correction_minutes ? (
                <span className="tag">真太阳时校正 {n.correction_minutes > 0 ? "+" : ""}{n.correction_minutes} 分钟</span>
              ) : null}
              <span className="tag">口径 {n.policy_version}</span>
              {ai && <span className="badge badge-ai">深读 · 不确定度 {ai.uncertainty ?? "—"}</span>}
            </div>
          </div>
          <div className="flex flex-wrap gap-[8px] print:hidden">
            <Link href={`/kline?chart_id=${chart.id}`} className="btn btn-ghost !h-[36px] !text-[0.84375rem] no-underline" style={{ lineHeight: "36px" }}>
              人生K线 →
            </Link>
            <button className="btn btn-ghost !h-[36px] !text-[0.84375rem]" onClick={scrollToReport}>
              查看轻规则报告 →
            </button>
            <button className="btn btn-ghost !h-[36px] !text-[0.84375rem]" onClick={() => window.print()}>
              打印
            </button>
          </div>
        </header>

        {/* 警告 */}
        {chart.warnings.length > 0 && (
          <div className="flex flex-col gap-[6px] mb-[20px]" data-ritual>
            {chart.warnings.map((w, i) => (
              <div key={i} className="alert" role="note">{w}</div>
            ))}
          </div>
        )}

        {/* ── 工作台双栏（demo .wb-grid：1fr | 300px） ── */}
        <div className="grid grid-cols-1 md:grid-cols-[1fr_300px] gap-[22px] items-start">
          {/* 主列 */}
          <div className="min-w-0">
            {/* 四柱盘 */}
            <div className="panel p-[22px] md:p-[22px_24px_20px] overflow-x-auto" data-ritual>
              <h3 className="!text-[0.875rem] mb-[16px] flex items-center gap-[8px] flex-wrap">
                四柱盘
                <span className="text-[0.75rem] text-[var(--ink-light)] font-normal" style={{ fontFamily: "var(--font-body)" }}>
                  天干 · 地支 · 藏干 · 十神 · 纳音 · 神煞 · 五行五色标注
                </span>
              </h3>
              <FourPillars
                pillars={c.四柱}
                shishen={c.十神}
                canggan={c.藏干}
                nayin={c.纳音}
                xunkong={c.空亡}
                shensha={c.神煞}
                note={rizhuNote}
              />
            </div>

            {/* 盘基信息条（demo .basic-strip：一次性不可变信息，四等分） */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-[1px] bg-[var(--border)] rounded-[10px] overflow-hidden mt-[20px]" data-ritual>
              <div className="bg-[var(--panel)] py-[14px] px-[16px]">
                <div className="text-[0.71875rem] text-[var(--ink-light)] tracking-[0.05em] mb-[5px]">起运岁数</div>
                <div className="text-[0.9375rem] font-semibold" style={{ fontFamily: "var(--font-display)" }}>
                  {qiyun.年} 岁 {qiyun.月} 个月
                </div>
                <div className="text-[0.71875rem] text-[var(--ink-light)] mt-[3px]">精确到 {qiyun.天} 日 {qiyun.时} 时</div>
              </div>
              <div className="bg-[var(--panel)] py-[14px] px-[16px]">
                <div className="text-[0.71875rem] text-[var(--ink-light)] tracking-[0.05em] mb-[5px]">空亡（日柱旬）</div>
                <div className="text-[0.9375rem] font-semibold" style={{ fontFamily: "var(--font-display)" }}>{c.空亡.日柱}</div>
                <div className="text-[0.71875rem] text-[var(--ink-light)] mt-[3px]">年柱旬空亡 {c.空亡.年柱}</div>
              </div>
              <div className="bg-[var(--panel)] py-[14px] px-[16px]">
                <div className="text-[0.71875rem] text-[var(--ink-light)] tracking-[0.05em] mb-[5px]">十二长生（月令）</div>
                <div className="text-[0.9375rem] font-semibold" style={{ fontFamily: "var(--font-display)" }}>{c.十二长生}</div>
                <div className="text-[0.71875rem] text-[var(--ink-light)] mt-[3px]">日主{reading.wangshuai.日主}·{reading.wangshuai.日主五行}</div>
              </div>
              <div className="bg-[var(--panel)] py-[14px] px-[16px]">
                <div className="text-[0.71875rem] text-[var(--ink-light)] tracking-[0.05em] mb-[5px]">天月二德</div>
                <div className="text-[0.9375rem] font-semibold" style={{ fontFamily: "var(--font-display)" }}>
                  {c.天月二德.天德 ?? "—"} · {c.天月二德.月德 ?? "—"}
                </div>
                <div className="text-[0.71875rem] text-[var(--ink-light)] mt-[3px]">月柱所值贵人德神</div>
              </div>
            </div>

            {/* 时间标准化对照卡（demo .time-card） */}
            <div className="panel p-[18px_20px] mt-[20px]" data-ritual>
              <h3 className="!text-[0.875rem] mb-[12px]">原始输入 / 标准化时间 / 真太阳时偏移</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-[24px] gap-y-[2px] text-[0.8125rem]">
                {([
                  ["原始输入", origInput],
                  ["真太阳时", formatCnDateTime(String(n.true_solar_datetime))],
                  ["校正分钟数", `${n.correction_minutes > 0 ? "+" : ""}${n.correction_minutes} 分钟`],
                  ["经度校正", `${n.longitude_correction_minutes > 0 ? "+" : ""}${n.longitude_correction_minutes} 分钟`],
                  ["均时差", `${n.equation_of_time_minutes > 0 ? "+" : ""}${n.equation_of_time_minutes} 分钟`],
                  ["时辰支", `${n.hour_branch}时`],
                  ["是否跨日", n.crossed_date_boundary ? "是" : "否"],
                  ["历法口径版本", n.policy_version],
                ] as [string, string][]).map(([k, v]) => (
                  <div key={k} className="flex justify-between py-[6px] border-b border-dashed border-[var(--border-soft)]">
                    <span className="text-[var(--ink-light)]">{k}</span>
                    <span style={{ fontFamily: "var(--font-display)" }}>{v}</span>
                  </div>
                ))}
              </div>
              <div className="mt-[12px] flex gap-[8px] flex-wrap">
                <span className="tag">警告：{n.warnings.length ? n.warnings.length : "无"}</span>
                {n.birth_place && <span className="tag">出生地：{n.birth_place}</span>}
                {n.longitude != null && <span className="tag">经度：{n.longitude}°E</span>}
              </div>
            </div>

            {/* 大运流年时间轴（demo .dayun-panel） */}
            <div className="panel p-[20px_22px] mt-[20px]" data-ritual>
              <h3 className="!text-[0.875rem]">大运流年时间轴</h3>
              <div className="text-[0.75rem] text-[var(--ink-light)] mt-[2px] mb-[16px]">
                横向 10 年一格，当前所处大运实心高亮。点击任意大运展开该步区间与干支五行。
              </div>
              <DayunTimeline dayun={c.大运} qiyunYear={qiyun.年} birthYear={birthYear} />
            </div>

            {/* ── 轻规则报告（demo 报告页内嵌） ───────── */}
            <section id="report" className="mt-[28px] scroll-mt-[80px]" data-ritual>
              <div className="flex items-center gap-[10px] text-[0.78125rem] text-[var(--ink-light)] mb-[8px] flex-wrap">
                <span className="text-[0.71875rem] px-[9px] py-[2px] rounded-[20px]" style={{ background: "var(--brand-light)", color: "var(--brand)" }}>
                  八字 · {chart.engine_name} {chart.engine_version}
                </span>
                <span>{genderLabel} · {origInput}（真太阳时校正）</span>
                <span>历法口径 {n.policy_version}</span>
              </div>
              <h2 className="!text-[1.5rem] mb-[20px]">轻规则报告</h2>
              <RuleReport
                reading={reading}
                meta={{
                  monthZhi: c.四柱.月[1],
                  engineName: chart.engine_name,
                  engineVersion: chart.engine_version,
                  policyVersion: chart.calendar_policy_version,
                }}
              />
            </section>

            {/* ── AI 深读 ─────────────────────────────── */}
            <section className="mt-[28px] print:break-before-page" data-ritual>
              <div className="panel p-[20px_22px]">
                <div className="flex items-center gap-[10px] mb-[4px] flex-wrap">
                  <h3 className="!text-[0.875rem] m-0">AI 深读</h3>
                  <span className="need-ai">需 AI 深读</span>
                  <span className="text-[0.75rem] text-[var(--ink-light)]">跃渊协议 · 证据分级</span>
                </div>
                <div className="text-[0.75rem] text-[var(--ink-light)] mb-[16px]">
                  格局成败、病药、用神六维、应期与分领域解读由云端 AI 产生；预测自动锁入「验证本」。
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-[20px]">
                  {/* 输入区 */}
                  <div className="flex flex-col gap-[8px]">
                    {!ai && (
                      <>
                        <label className="text-[0.8125rem] text-[var(--ink-light)]">关注问题（可选）</label>
                        <textarea
                          className="field h-24 resize-none"
                          placeholder="如：我今年运势怎么样？ / 重点看事业…"
                          value={focus}
                          onChange={(e) => setFocus(e.target.value)}
                        />
                        <p className="m-0 text-[0.75rem] text-[var(--ink-light)]">
                          需先在「设置」配置 AI，深读可能需要一两分钟。
                        </p>
                        <button className="btn mt-[6px] w-full" onClick={deepRead} disabled={aiBusy} data-state={aiBusy ? "loading" : undefined}>
                          {aiBusy ? "深读中（可能需一两分钟）…" : "开始深读"}
                        </button>
                        {aiErr && (
                          <p role="alert" className="m-0 text-[0.84375rem] text-[var(--fire)]">{aiErr}</p>
                        )}
                      </>
                    )}
                    {ai && (
                      <div className="flex flex-col gap-[8px]">
                        <p className="m-0 text-[1.125rem] font-semibold text-[var(--brand)] leading-relaxed" style={{ fontFamily: "var(--font-display)" }}>
                          {ai.summary?.core ?? "—"}
                        </p>
                        <p className="m-0 text-[0.875rem]">
                          {ai.summary?.daymaster} · {ai.summary?.pattern} · {ai.summary?.yongshen}
                        </p>
                        {ai.summary?.uncertainty_reason && (
                          <p className="m-0 text-[0.75rem] text-[var(--ink-light)]">不确定来源：{ai.summary.uncertainty_reason}</p>
                        )}
                        <button className="btn btn-ghost !h-[32px] !text-[0.8125rem] w-fit mt-[4px] print:hidden" onClick={() => { setAi(null); setAiErr(""); }}>
                          重新深读
                        </button>
                      </div>
                    )}
                  </div>

                  {/* 结果区 */}
                  {ai ? (
                    <div className="flex flex-col gap-[16px]">
                      {ai.routes && ai.routes.length > 0 && (
                        <div className="grid gap-[8px]">
                          {ai.routes.map((r, i) => (
                            <div key={i} className="panel p-[14px_16px]" style={{ borderRadius: 8 }}>
                              <p className="m-0 font-semibold text-[var(--brand)] text-[0.84375rem]" style={{ fontFamily: "var(--font-display)" }}>{r.name}</p>
                              <p className="m-0 mt-[4px] text-[0.84375rem]">{r.verdict}</p>
                              <p className="m-0 mt-[4px] text-[0.75rem] text-[var(--ink-light)]">
                                {r.evidence}{r.discriminate_year ? ` · 判别年份 ${r.discriminate_year}` : ""}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                      {ai.predictions && ai.predictions.length > 0 && (
                        <div className="bg-[var(--brand-light)] rounded-[8px] p-[12px_16px]">
                          <b className="text-[var(--brand)] text-[0.84375rem]">预测已锁定进验证本：</b>
                          <ul className="m-0 mt-[4px] pl-[16px] text-[0.84375rem]">
                            {ai.predictions.map((p, i) => (
                              <li key={i}>
                                {p.window}：{p.theme}
                                {p.falsifier ? `（推翻条件：${p.falsifier}）` : ""}
                              </li>
                            ))}
                          </ul>
                          <Link href="/verify" className="inline-block mt-[4px] text-[0.84375rem] underline text-[var(--brand)]">去验证本 →</Link>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="bg-[#fdfcf9] border border-[var(--border-soft)] rounded-[8px] p-[20px] min-h-[180px] flex flex-col justify-center items-center text-center text-[var(--ink-light)]">
                      <p className="m-0 text-[0.84375rem] max-w-sm leading-[1.7]">
                        深读基于盘面强度、五行平衡与当前大运做综合研判，输出证据分级与可验证预测。
                      </p>
                    </div>
                  )}
                </div>

                {ai?.domains && (
                  <div className="mt-[20px] pt-[16px] border-t border-[var(--border-soft)]">
                    <h4 className="!text-[0.875rem] mb-[12px]">领域</h4>
                    <div className="grid gap-[12px] md:grid-cols-2">
                      {Object.entries(ai.domains).map(([k, v]) => (
                        <div key={k} className="panel p-[14px_16px]" style={{ borderRadius: 10 }}>
                          <div className="text-[0.875rem] font-semibold mb-[4px] text-[var(--brand)]" style={{ fontFamily: "var(--font-display)" }}>{k}</div>
                          <p className="m-0 text-[0.8125rem] whitespace-pre-wrap leading-[1.7]">{v}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {ai?.evidence && ai.evidence.length > 0 && (
                  <details className="mt-[14px]">
                    <summary className="cursor-pointer text-[0.8125rem] text-[var(--ink-light)]">
                      证据链（{ai.evidence.length} 条）
                    </summary>
                    <ul className="m-0 mt-[10px] p-0 list-none text-[0.84375rem] flex flex-col gap-[6px]">
                      {ai.evidence.map((e, i) => (
                        <li key={i}>
                          <span className="badge mr-[6px]">{e.grade}</span>{e.claim}
                          <span className="text-[var(--ink-light)]"> — {e.basis}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            </section>
          </div>

          {/* 侧栏（demo：三张独立卡片） */}
          <aside className="flex flex-col gap-[18px] md:sticky md:top-[80px]">
            <div className="panel p-[18px_20px]" data-ritual>
              <h3 className="!text-[0.875rem] mb-[14px]">五行分布</h3>
              <WuxingMeter counts={reading.wuxing_counts} />
            </div>

            <div className="panel p-[18px_20px]" data-ritual>
              <h3 className="!text-[0.875rem] mb-[14px]">日主旺衰倾向</h3>
              <div className="grid grid-cols-2 gap-[6px] mb-[10px]">
                {([
                  ["得令", reading.wangshuai.得令],
                  ["得地", reading.wangshuai.得地],
                  ["得生", reading.wangshuai.得生],
                  ["得助", reading.wangshuai.得助],
                ] as [string, boolean][]).map(([label, ok]) => (
                  <div
                    key={label}
                    className="flex justify-between items-center text-[0.78125rem] px-[10px] py-[6px] rounded-[6px]"
                    style={{
                      background: ok ? "var(--brand-light)" : "var(--border-soft)",
                      color: ok ? "var(--brand)" : "var(--ink-light)",
                    }}
                  >
                    <span>{label}</span>
                    <span aria-hidden>{ok ? "✓" : "—"}</span>
                  </div>
                ))}
              </div>
              <div className="tendency-box">
                <div className="lead">{reading.wangshuai.tendency}</div>
                <div className="desc">{reading.wangshuai.note}</div>
              </div>
            </div>

            <div className="panel p-[18px_20px]" data-ritual>
              <h3 className="!text-[0.875rem] mb-[14px]">调候用神速览</h3>
              <div className="flex flex-wrap gap-[6px]">
                {reading.tiaohou.yongshen.map((gan) => (
                  <span key={gan} className="kw">● 调候：{gan}{ganWx(gan)}</span>
                ))}
              </div>
              <div className="text-[0.75rem] text-[var(--ink-light)] mt-[8px] leading-[1.7]">
                符号遵循跃渊系统：● 用神。完整喜用 / 忌神判定属
                <span className="el-fire-t">「需 AI 深读」</span>范围，规则层不下断语。
              </div>
              <div className="text-[0.75rem] text-[var(--ink-light)] mt-[6px] pt-[8px] border-t border-dashed border-[var(--border-soft)]">
                {reading.tiaohou.note}
              </div>
            </div>
          </aside>
        </div>

        <footer className="pt-[var(--space-2xl)] mt-[16px] flex justify-between items-center flex-wrap gap-[8px] print:hidden" style={{ borderTop: "var(--rule)" }}>
          <Link href="/" className="text-[0.84375rem] underline underline-offset-4 decoration-[var(--color-border-strong)] text-[var(--ink-light)]">← 返回</Link>
          <span className="text-[0.75rem] text-[var(--ink-light)]">
            {formatCnDate(chart.computed_at)} · {chart.engine_name} {chart.engine_version}
          </span>
        </footer>
      </main>
    </div>
  );
}
