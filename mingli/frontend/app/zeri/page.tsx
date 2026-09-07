"use client";

import { FormEvent, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { useLoadReveal } from "@/lib/gsap";

interface HourRow { 时辰: string; 神: string; 吉: boolean }
interface DayInfo {
  date: string; lunar: string; day_ganzhi: string; month_zhi: string;
  jianchu: string; jianchu_note: string; is_yuepo: boolean; sansha_fang: string;
  hours: HourRow[]; suitable_events: string[];
  score?: number; verdict?: string;
}
interface Recommend {
  event: string; rule_note: string;
  best_days: { date: string; lunar: string; day_ganzhi: string; jianchu: string; hours_ji: string[] }[];
  days: DayInfo[];
}

const EVENTS = [
  "入宅", "搬家", "安床", "开业", "动土", "装修", "上梁", "婚嫁", "订婚", "签约",
  "出行", "求职", "考试", "入学", "买车", "求医", "诉讼", "祭祀", "祈福", "安葬",
];

/* ── 家人冲煞对照：日支六冲 → 生肖 ── */
const ZHI = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"];
const ZODIAC = ["鼠", "牛", "虎", "兔", "龙", "蛇", "马", "羊", "猴", "鸡", "狗", "猪"];
const CHONG: Record<string, string> = {
  子: "午", 午: "子", 丑: "未", 未: "丑", 寅: "申", 申: "寅",
  卯: "酉", 酉: "卯", 辰: "戌", 戌: "辰", 巳: "亥", 亥: "巳",
};

function dayChong(dayGanzhi: string): { zhi: string; animal: string } | null {
  const zhi = dayGanzhi?.[1];
  if (!zhi || !CHONG[zhi]) return null;
  const c = CHONG[zhi];
  return { zhi: c, animal: ZODIAC[ZHI.indexOf(c)] };
}

export default function ZeriPage() {
  const revealRef = useLoadReveal<HTMLDivElement>();
  const [event, setEvent] = useState("开业");
  const [days, setDays] = useState(14);
  const [rec, setRec] = useState<Recommend | null>(null);
  const [today, setToday] = useState<DayInfo | null>(null);
  const [openDay, setOpenDay] = useState<DayInfo | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [family, setFamily] = useState<{ name: string; animal: string }[]>([]);

  useEffect(() => {
    api.get<{ name: string; birth_profile?: { year?: number } | null }[]>("/api/person")
      .then((list) =>
        setFamily(
          list
            .filter((p) => p.birth_profile?.year)
            .map((p) => ({ name: p.name, animal: ZODIAC[(((p.birth_profile!.year as number) - 4) % 12 + 12) % 12] })),
        ),
      )
      .catch(() => {});
  }, []);

  useEffect(() => {
    api.get<DayInfo>(`/api/zeri/day/${new Date().toISOString().slice(0, 10)}`).then(setToday).catch(() => {});
  }, []);

  async function run(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      setRec(await api.get<Recommend>(`/api/zeri/recommend?event=${encodeURIComponent(event)}&days=${days}`));
    } catch (e2) {
      setErr(e2 instanceof ApiError ? e2.message : String(e2));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={revealRef}>
      <main className="w-full max-w-[1180px] 2xl:max-w-[1320px] mx-auto px-[var(--space-md)] md:px-[28px] py-[var(--space-xl)] md:py-[var(--space-3xl)] flex flex-col gap-[var(--space-lg)]">
        <h1 className="!text-[1.625rem] font-display font-semibold text-[var(--color-primary)] m-0" data-reveal>择日</h1>

        {/* 今日速览 */}
        {today && (
          <div className="panel p-[var(--space-lg)] flex flex-col gap-[var(--space-sm)]" data-reveal>
            <div className="flex flex-wrap items-center gap-[var(--space-sm)]">
              <h2 className="!text-[var(--text-base)] m-0">今日 {today.lunar} · {today.day_ganzhi}日</h2>
              <span className="badge" style={{ background: today.jianchu === "破" ? "var(--color-danger-tint)" : "var(--primary-fixed)", color: today.jianchu === "破" ? "var(--color-danger)" : "var(--color-primary)" }}>
                {today.jianchu}日
              </span>
              <span className="badge">三煞在{today.sansha_fang}</span>
              {today.is_yuepo && <span className="badge" style={{ background: "var(--color-danger-tint)", color: "var(--color-danger)" }}>月破日 · 大事勿用</span>}
            </div>
            <p className="m-0 text-[var(--text-sm)] text-[var(--color-ink-2)]">{today.jianchu_note}</p>
            <div className="flex flex-wrap gap-[var(--space-2xs)]">
              {today.hours.map((h) => (
                <span key={h.时辰} className="badge" title={`${h.神}${h.吉 ? "（黄道吉时）" : "（黑道）"}`}
                  style={h.吉 ? { background: "var(--primary-fixed)", color: "var(--color-primary)" } : { opacity: 0.7 }}>
                  {h.时辰}
                </span>
              ))}
            </div>
            <p className="m-0 text-[var(--text-xs)] text-[var(--color-ink-3)]">绿色为黄道吉时（青龙/明堂/金匮/天德/玉堂/司命）</p>
          </div>
        )}

        {/* 事项择日 */}
        <form onSubmit={run} className="panel p-[var(--space-lg)] flex flex-wrap items-end gap-[var(--space-md)]" data-reveal>
          <label className="block">
            <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-xs)]">事项</span>
            <select className="field" value={event} onChange={(e) => setEvent(e.target.value)}>
              {EVENTS.map((e2) => <option key={e2}>{e2}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-xs)]">往后看几天</span>
            <select className="field" value={days} onChange={(e) => setDays(+e.target.value)}>
              {[7, 14, 30, 60, 90].map((d) => <option key={d} value={d}>{d} 天</option>)}
            </select>
          </label>
          <button className="btn" disabled={busy} data-state={busy ? "loading" : undefined}>
            <span className="ms-icon" style={{ fontSize: 18 }}>event_available</span>
            {busy ? "推算中…" : "择日推荐"}
          </button>
        </form>

        {err && <div className="alert" role="alert">{err}</div>}

        {rec && (
          <div className="flex flex-col gap-[var(--space-md)]" data-reveal>
            <div className="alert">{rec.rule_note}</div>

            {rec.best_days.length > 0 && (
              <div className="grid gap-[var(--space-sm)] sm:grid-cols-2 lg:grid-cols-3">
                {rec.best_days.map((b) => (
                  <div key={b.date} className="panel p-[var(--space-md)]" style={{ borderLeft: "3px solid var(--color-primary)" }}>
                    <div className="flex items-center justify-between">
                      <b className="font-display text-[var(--color-primary)]">{b.date}</b>
                      <span className="badge">{b.day_ganzhi} · {b.jianchu}日</span>
                    </div>
                    <p className="m-0 mt-[var(--space-2xs)] text-[var(--text-sm)] text-[var(--color-ink-2)]">{b.lunar}</p>
                    <p className="m-0 mt-[var(--space-2xs)] text-[var(--text-xs)] text-[var(--color-ink-3)]">吉时：{b.hours_ji.join("、")}</p>
                  </div>
                ))}
              </div>
            )}

            {/* 每日明细（点击展开时辰表） */}
            <div className="panel p-[var(--space-md)]">
              <h2 className="!text-[var(--text-base)] mb-[var(--space-sm)]">每日明细（点击展开时辰吉凶）</h2>
              <ul className="m-0 p-0 list-none flex flex-col">
                {rec.days.map((d) => (
                  <li key={d.date} className="border-t border-[var(--color-border)]">
                    <button type="button"
                      className="w-full flex flex-wrap items-center gap-[var(--space-sm)] py-[var(--space-2xs)] px-[var(--space-2xs)] bg-transparent border-none cursor-pointer text-left hover:bg-[var(--color-surface-2)] rounded-[var(--radius-sm)]"
                      onClick={() => setOpenDay(openDay?.date === d.date ? null : d)}>
                      <span className="data-mono w-[110px]" style={{ fontSize: "var(--text-xs)" }}>{d.date}</span>
                      <span className="badge">{d.day_ganzhi}</span>
                      <span className="badge" style={d.jianchu === "破" ? { background: "var(--color-danger-tint)", color: "var(--color-danger)" } : undefined}>{d.jianchu}</span>
                      <span className="text-[var(--text-sm)] flex-1 min-w-[140px]" style={{ color: d.score === 90 ? "var(--color-primary)" : d.score === 30 || d.score === 0 ? "var(--color-danger)" : "var(--color-ink-2)" }}>
                        {d.verdict}
                      </span>
                      <span className="ms-icon text-[var(--color-ink-3)]" style={{ fontSize: 16 }}>{openDay?.date === d.date ? "expand_less" : "expand_more"}</span>
                    </button>
                    {openDay?.date === d.date && (
                      <div className="pb-[var(--space-xs)] px-[var(--space-2xs)] flex flex-wrap gap-[var(--space-2xs)]">
                        {d.hours.map((h) => (
                          <span key={h.时辰} className="badge" title={h.神}
                            style={h.吉 ? { background: "var(--primary-fixed)", color: "var(--color-primary)" } : { opacity: 0.7 }}>
                            {h.时辰}
                          </span>
                        ))}
                        {dayChong(d.day_ganzhi) && (
                          (() => {
                            const c = dayChong(d.day_ganzhi)!;
                            const hit = family.filter((f) => f.animal === c.animal);
                            return (
                              <span
                                key="chong"
                                className="badge"
                                style={hit.length ? { background: "var(--color-danger-tint)", color: "var(--color-danger)" } : undefined}
                              >
                                日冲{c.zhi}（属{c.animal}）{hit.length ? `· 冲家人：${hit.map((f) => f.name).join("、")}` : ""}
                              </span>
                            );
                          })()
                        )}
                        <span className="badge">三煞{d.sansha_fang}</span>
                        {d.suitable_events.length > 0 && <span className="badge">当日宜：{d.suitable_events.join("、")}</span>}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
