"use client";

import { useEffect, useMemo, useState } from "react";
import { api, Person } from "@/lib/api";
import { useLoadReveal } from "@/lib/gsap";
import { ganWx, zhiWx, WX_COLOR } from "@/components/wuxing";
import { useLocale } from "@/lib/i18n";

interface AlmanacTime { zhi: string; tian_shen: string; type: string; luck: "吉" | "凶" }
interface Almanac {
  date: string; lunar: string; year_gz: string; month_gz: string; day_gz: string;
  yi: string[]; ji: string[]; chong: string; sha: string; xiu: string;
  xi_desc: string; fu_shen: string; cai_shen: string;
  jieqi: { current: string; hou: string; wu_hou: string; next: string; days_to_next: number };
  times: AlmanacTime[];
}
interface DailyOverview {
  almanac: Almanac; day_ganzhi: string; birth_year?: number | null;
  dayun_now: { 干支: string; 起: number; 止: number } | null;
  dayun_note: string; day_note: string; note: string;
  person: { id: number; name: string } | null;
  fortune_score?: {
    day_ganzhi: string; overall_score: number;
    aspects: { career: number; wealth: number; relationship: number; health: number };
    basis: string; policy_version: string; note: string;
    lucky_numbers?: number[]; lucky_colors?: string[];
    auspicious_hours?: string[]; advice?: string[];
  } | null;
}
interface WuyunLiuqi {
  ganzhi: string; 中运: string; 司天: string; 在泉: string; 体质倾向: string; 建议: string; disclaimer: string;
}
interface Ziwoo { now: [string, string, string]; table: [string, string, string][] }

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];

/** 「我生流日（食伤日：宜表达、创作、输出）」→ 标签 + 建议 */
function parseDayNote(note: string): { label: string; tip: string } | null {
  const m = note.match(/^(.*?)（(.*?)[：:](.*)）$/);
  if (!m) return null;
  return { label: m[2], tip: m[3] };
}

export default function DailyPage() {
  const revealRef = useLoadReveal<HTMLDivElement>();
  const [persons, setPersons] = useState<Person[]>([]);
  const [pid, setPid] = useState<number | null>(null);
  const [daily, setDaily] = useState<DailyOverview | null>(null);
  const [wylq, setWylq] = useState<WuyunLiuqi | null>(null);
  const [zw, setZw] = useState<Ziwoo | null>(null);
  const [err, setErr] = useState("");
  const [selTime, setSelTime] = useState<number | null>(null); // 时间轴选中时辰（默认当前）
  const { t } = useLocale();

  useEffect(() => {
    api.get<Person[]>("/api/person").then((list) => {
      setPersons(list);
      if (list.length) setPid(list[0].id);
    });
    api.get<Ziwoo>("/api/medical/ziwoo-liuzhu").then(setZw).catch(() => {});
  }, []);

  useEffect(() => {
    if (pid == null) return;
    setErr("");
    setDaily(null);
    api.get<DailyOverview>(`/api/daily/${pid}`).then(setDaily).catch((e) => setErr(String(e.message ?? e)));
  }, [pid]);

  useEffect(() => {
    if (!daily) return;
    // 五运六气按「出生年」算体质倾向（无出生年时退回当前年）
    const y = daily.birth_year ?? Number(daily.almanac.date.slice(0, 4));
    api.get<WuyunLiuqi>(`/api/medical/wuyun-liuqi/${y}`).then(setWylq).catch(() => {});
  }, [daily]);

  const alm = daily?.almanac;
  const nowIdx = useMemo(() => {
    if (!zw) return null;
    const zhi = zw.now[0][0];
    return zw.table.findIndex(([t]) => t[0] === zhi);
  }, [zw]);
  const active = selTime ?? nowIdx;
  const dayNote = daily?.day_note ? parseDayNote(daily.day_note) : null;

  return (
    <div ref={revealRef}>
      <main className="w-full max-w-[1180px] 2xl:max-w-[1320px] mx-auto px-[var(--space-md)] md:px-[28px] py-[var(--space-xl)] md:py-[var(--space-3xl)] flex flex-col gap-[var(--space-lg)]">
        {/* 头行：标题 + 人物切换 */}
        <div className="flex flex-wrap items-center justify-between gap-[var(--space-sm)]" data-reveal>
          <h1 className="!text-[1.625rem] font-display font-semibold text-[var(--color-primary)] m-0">{t("daily.title")}</h1>
          {persons.length > 1 && (
            <div className="flex flex-wrap gap-[var(--space-2xs)]">
              {persons.map((p) => (
                <button
                  key={p.id}
                  className="badge cursor-pointer"
                  aria-pressed={pid === p.id}
                  onClick={() => setPid(p.id)}
                  style={pid === p.id ? { background: "var(--primary-fixed)", color: "var(--color-primary)" } : undefined}
                >
                  {p.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {err && <div className="alert" role="alert">{err}（先去「排盘」建一张八字盘）</div>}
        {persons.length === 0 && !err && (
          <div className="alert">还没有人物档案——先回首页新建档案并排一张八字盘，这里会生成个人化内容。</div>
        )}

        {daily && alm && (
          <>
            {/* ── Banner：老黄历日历牌 + 宜忌对分 ─────────── */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-[var(--space-lg)] items-stretch">
              {/* 日历牌 */}
              <section
                className="panel md:col-span-4 p-[var(--space-md)] flex flex-col items-center"
                data-reveal
                aria-label="今日日历牌"
              >
                <div className="flex flex-col items-center gap-[var(--space-md)] w-full grow py-[var(--space-2xs)]">
                  {/* 牌头：公历 */}
                  <p className="m-0 data-mono text-[var(--text-sm)] text-[var(--color-ink-2)]">
                    {alm.date.replaceAll("-", "/")} · 星期{WEEKDAYS[new Date(alm.date).getDay()]}
                  </p>

                  {/* 牌心：竖排干支（五行着色）+ 竖排农历 */}
                  <div className="flex items-stretch gap-[var(--space-md)]">
                    <div
                      className="flex flex-col items-center px-[var(--space-xl)] py-[var(--space-sm)] rounded-[var(--radius-lg)]"
                      style={{ border: "1px solid var(--color-border-strong)" }}
                      aria-label={`今日${daily.day_ganzhi}日`}
                    >
                      <span
                        className="font-display font-semibold leading-[1.15] m-0"
                        style={{ fontSize: 52, color: WX_COLOR[ganWx(daily.day_ganzhi[0])] }}
                      >
                        {daily.day_ganzhi[0]}
                      </span>
                      <span className="block w-[70%] h-px my-[6px]" style={{ background: "var(--color-border)" }} />
                      <span
                        className="font-display font-semibold leading-[1.15] m-0"
                        style={{ fontSize: 52, color: WX_COLOR[zhiWx(daily.day_ganzhi[1])] }}
                      >
                        {daily.day_ganzhi[1]}
                      </span>
                    </div>
                    <p
                      className="m-0 font-display text-[0.8125rem] text-[var(--color-ink-2)] tracking-[0.35em] pt-[2px]"
                      style={{ writingMode: "vertical-rl" }}
                    >
                      {alm.lunar}
                    </p>
                  </div>

                  {/* 牌基：年月干支 / 节气物候 / 冲煞 */}
                  <div className="flex flex-col items-center gap-[var(--space-2xs)] w-full pt-[var(--space-2xs)] border-t border-[var(--color-border-soft)] mt-auto">
                    <p className="m-0 font-display text-[0.8125rem] text-[var(--color-ink-2)]">
                      {alm.year_gz}年 · {alm.month_gz}月
                    </p>
                    {alm.jieqi && (
                      <p className="m-0 text-[0.8125rem]">
                        {alm.jieqi.hou}「{alm.jieqi.wu_hou}」
                        <span className="text-[var(--color-ink-3)]">
                          {" "}· 距{alm.jieqi.next}还有{alm.jieqi.days_to_next}天
                        </span>
                      </p>
                    )}
                    <p className="m-0 text-[0.75rem] text-[var(--color-ink-3)]">
                      冲{alm.chong}{alm.sha ? ` · 煞${alm.sha}` : ""}
                    </p>
                  </div>
                </div>
              </section>

              {/* 宜忌对分 */}
              <section className="panel md:col-span-8 p-0 grid grid-cols-1 sm:grid-cols-2 overflow-hidden" data-reveal aria-label="今日宜忌">
                <div className="flex flex-col gap-[var(--space-md)] p-[var(--space-lg)]" style={{ background: "var(--brand-light)" }}>
                  <div className="flex items-baseline gap-[var(--space-sm)]">
                    <span className="font-display font-semibold text-[1.625rem] text-[var(--color-primary)] leading-none">宜</span>
                    <span className="label-caps text-[var(--color-ink-2)]">今日适宜</span>
                  </div>
                  <div className="flex flex-wrap gap-[var(--space-2xs)] content-start">
                    {alm.yi.map((w) => (
                      <span
                        key={w}
                        className="text-[0.8125rem] leading-[1.6] px-[10px] py-[2px] rounded-[var(--radius-full)]"
                        style={{ background: "var(--panel)" }}
                      >
                        {w}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-[var(--space-md)] p-[var(--space-lg)]" style={{ background: "var(--surface-container)" }}>
                  <div className="flex items-baseline gap-[var(--space-sm)]">
                    <span className="font-display font-semibold text-[1.625rem] text-[var(--color-ink-2)] leading-none">忌</span>
                    <span className="label-caps text-[var(--color-ink-3)]">今日避免</span>
                  </div>
                  <div className="flex flex-wrap gap-[var(--space-2xs)] content-start">
                    {alm.ji.map((w) => (
                      <span
                        key={w}
                        className="text-[0.8125rem] leading-[1.6] px-[10px] py-[2px] rounded-[var(--radius-full)] text-[var(--color-ink-2)]"
                        style={{ background: "var(--panel)" }}
                      >
                        {w}
                      </span>
                    ))}
                  </div>
                </div>
              </section>
            </div>

            {/* ── 第二行：我的今日 / 五运六气 / 黄历细项 ────── */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-[var(--space-lg)]">
              {/* 我的今日（浅色，左侧墨绿粗线做视觉锚点） */}
              <section
                className="panel p-[var(--space-lg)]"
                style={{ borderLeft: "3px solid var(--brand)" }}
                data-reveal
                aria-label="我的今日"
              >
                <div className="flex items-center justify-between mb-[var(--space-sm)]">
                  <h2 className="label-caps m-0">我的今日</h2>
                  {daily.person && <span className="badge badge-self">{daily.person.name}</span>}
                </div>
                {daily.dayun_now ? (
                  <>
                    <p className="m-0 text-[var(--text-base)]">
                      行 <b className="font-display text-[1.125rem] text-[var(--color-primary)]">{daily.dayun_now.干支}</b> 大运
                      <span className="data-mono text-[var(--color-ink-2)]">（{daily.dayun_now.起}–{daily.dayun_now.止}）</span>
                    </p>
                    <p className="m-0 mt-[var(--space-2xs)] text-[0.75rem] text-[var(--color-ink-3)]">{daily.dayun_note}</p>
                  </>
                ) : (
                  <p className="m-0 text-[var(--text-sm)] text-[var(--color-ink-3)]">{daily.dayun_note}</p>
                )}
                <div className="mt-[var(--space-sm)] pt-[var(--space-sm)] border-t border-[var(--color-border-soft)]">
                  {dayNote ? (
                    <p className="m-0 text-[var(--text-sm)]">
                      今日为 <b className="font-display text-[var(--color-primary)]">{dayNote.label}</b>
                      <span className="text-[var(--color-ink-2)]"> —— {dayNote.tip}</span>
                    </p>
                  ) : (
                    daily.day_note && (
                      <p className="m-0 text-[var(--text-sm)] text-[var(--color-ink-2)]">{daily.day_note}</p>
                    )
                  )}
                  {daily.fortune_score && (
                    <div className="mt-[var(--space-xs)]">
                      <div className="flex items-center gap-[8px]">
                        <span
                          className="inline-flex items-center justify-center rounded-full shrink-0"
                          style={{ width: 40, height: 40, border: "2px solid var(--brand)", background: "var(--brand-light)" }}
                          aria-label={`今日评分 ${daily.fortune_score.overall_score}`}
                        >
                          <span className="data-mono text-[0.9375rem] font-bold" style={{ color: "var(--brand)" }}>
                            {daily.fortune_score.overall_score}
                          </span>
                        </span>
                        <div className="text-[0.75rem] leading-[1.6] min-w-0">
                          <div className="text-[var(--color-ink-2)]">{daily.fortune_score.basis}</div>
                          <div className="text-[var(--color-ink-3)]">
                            {(["career", "wealth", "relationship", "health"] as const).map((k, i, arr) => (
                              <span key={k}>
                                {({ career: "事业", wealth: "财富", relationship: "感情", health: "身心" } as const)[k]}{" "}
                                <span className="data-mono">{daily.fortune_score!.aspects[k]}</span>
                                {i < arr.length - 1 ? " · " : ""}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                      {(daily.fortune_score.lucky_numbers?.length || daily.fortune_score.auspicious_hours?.length) && (
                        <div className="mt-[var(--space-2xs)] pt-[var(--space-2xs)] border-t border-[var(--color-border-soft)] text-[0.75rem] leading-[1.8]">
                          <div>
                            <span className="text-[var(--color-ink-3)]">幸运数：</span>
                            <span className="data-mono">{daily.fortune_score.lucky_numbers?.join(" · ")}</span>
                            <span className="text-[var(--color-ink-3)]"> · 幸运色：</span>
                            {daily.fortune_score.lucky_colors?.join(" / ")}
                          </div>
                          <div>
                            <span className="text-[var(--color-ink-3)]">吉时：</span>
                            {daily.fortune_score.auspicious_hours?.join("、")}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </section>

              {/* 五运六气 */}
              {wylq && (
                <section className="panel p-[var(--space-lg)]" data-reveal aria-label="五运六气">
                  <h2 className="label-caps m-0 mb-[var(--space-sm)]">五运六气 · {wylq.ganzhi}年生（体质）</h2>
                  <div className="grid grid-cols-3 gap-[var(--space-2xs)] mb-[var(--space-sm)]">
                    {([["中运", wylq.中运], ["司天", wylq.司天], ["在泉", wylq.在泉]] as const).map(([k, v]) => (
                      <div key={k} className="rounded-[var(--radius-md)] px-[var(--space-2xs)] py-[var(--space-2xs)] text-center" style={{ background: "var(--brand-light)" }}>
                        <div className="text-[0.6875rem] text-[var(--color-ink-3)] mb-[2px]">{k}</div>
                        <div className="font-display text-[0.875rem] text-[var(--color-primary)]">{v}</div>
                      </div>
                    ))}
                  </div>
                  <p className="m-0 text-[0.8125rem]">体质倾向：{wylq.体质倾向}</p>
                  <p className="m-0 mt-[var(--space-2xs)] text-[0.8125rem]">{wylq.建议}</p>
                  <p className="m-0 mt-[var(--space-xs)] text-[0.75rem] text-[var(--color-ink-3)]">{wylq.disclaimer}</p>
                </section>
              )}

              {/* 黄历细项 */}
              <section className="panel p-[var(--space-lg)]" data-reveal aria-label="黄历细项">
                <h2 className="label-caps m-0 mb-[var(--space-sm)]">黄历细项</h2>
                <ul className="m-0 p-0 list-none flex flex-col text-[0.8125rem]">
                  {([
                    ["喜神方位", alm.xi_desc], ["福神方位", alm.fu_shen], ["财神方位", alm.cai_shen], ["二十八宿", alm.xiu],
                  ] as const).map(([k, v]) => (
                    <li key={k} className="flex justify-between items-baseline py-[var(--space-2xs)] border-b border-[var(--color-border-soft)] last:border-b-0">
                      <span className="text-[var(--color-ink-3)]">{k}</span>
                      <span className="font-display">{v}</span>
                    </li>
                  ))}
                </ul>
                <p className="m-0 mt-[var(--space-xs)] text-[0.75rem] text-[var(--color-ink-3)]">{daily.note}</p>
              </section>
            </div>

            {/* ── 子午流注时间轴（含时辰吉凶）──────────────── */}
            {zw && (
              <section className="panel p-[var(--space-lg)]" data-reveal aria-label="子午流注十二时辰">
                <div className="flex items-center justify-between flex-wrap gap-[var(--space-2xs)] mb-[var(--space-md)]">
                  <h2 className="label-caps m-0">子午流注 · 十二时辰</h2>
                  <div className="flex items-center gap-[var(--space-md)] text-[0.75rem] text-[var(--color-ink-3)]">
                    <span className="inline-flex items-center gap-[6px]">
                      <span className="inline-block w-[10px] h-[10px] rounded-[3px]" style={{ background: "var(--brand-light)", border: "1px solid var(--primary-fixed-dim)" }} />
                      黄道吉时
                    </span>
                    <span className="inline-flex items-center gap-[6px]">
                      <span className="inline-block w-[10px] h-[10px] rounded-[3px]" style={{ background: "var(--surface-container)" }} />
                      黑道凶时
                    </span>
                  </div>
                </div>

                {/* 12 格均分：吉=墨绿浅底，凶=灰底，当前=描边加粗 */}
                <div role="tablist" aria-label="时辰选择" className="grid grid-cols-6 md:grid-cols-12 gap-[var(--space-2xs)]">
                  {zw.table.map(([t, meridian], i) => {
                    const luck = alm.times[i]?.luck ?? "凶";
                    const isLucky = luck === "吉";
                    const isActive = active === i;
                    const isNow = nowIdx === i;
                    return (
                      <button
                        key={t}
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => setSelTime(i)}
                        className="relative flex flex-col items-center justify-center gap-[1px] py-[10px] rounded-[var(--radius-md)] cursor-pointer"
                        style={{
                          background: isActive
                            ? isLucky ? "var(--primary-fixed-dim)" : "var(--surface-container-high)"
                            : isLucky ? "var(--brand-light)" : "var(--surface-container)",
                          color: isLucky ? "var(--brand)" : "var(--ink-light)",
                          border: isActive ? "1.5px solid var(--brand)" : "1px solid transparent",
                          fontWeight: isActive ? 600 : 400,
                        }}
                      >
                        <span className="font-display text-[1.0625rem] leading-[1.2]">{t[0]}</span>
                        <span className="text-[0.6875rem]">{luck}</span>
                        {isNow && (
                          <span
                            className="absolute -top-[4px] right-[6px] w-[6px] h-[6px] rounded-full"
                            style={{ background: "var(--brand)", boxShadow: "0 0 0 2px var(--panel)" }}
                            aria-label="当前时辰"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* 展开区：选中时辰的经络与建议 */}
                {active != null && (
                  <div
                    key={active}
                    className="mt-[var(--space-md)] p-[var(--space-md)] rounded-[var(--radius-md)] flex flex-wrap items-baseline gap-x-[var(--space-md)] gap-y-[var(--space-2xs)]"
                    style={{ background: "var(--color-surface-2)", border: "1px solid var(--color-border-soft)" }}
                  >
                    <b className="font-display text-[1rem] text-[var(--color-primary)]">{zw.table[active][0]}时</b>
                    <span className="text-[var(--text-sm)]">{zw.table[active][1]} 当令</span>
                    {alm.times[active] && (
                      <span className="badge" style={
                        alm.times[active].luck === "吉"
                          ? { background: "var(--brand-light)", color: "var(--brand)", borderColor: "transparent" }
                          : { background: "var(--surface-container)", color: "var(--ink-light)", borderColor: "transparent" }
                      }>
                        {alm.times[active].tian_shen} · {alm.times[active].type}{alm.times[active].luck}
                      </span>
                    )}
                    <span className="text-[0.8125rem] text-[var(--color-ink-2)]">{zw.table[active][2]}</span>
                    {nowIdx === active && <span className="text-[0.75rem] text-[var(--color-primary)]">当前时辰</span>}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
