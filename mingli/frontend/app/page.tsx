"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, CityProvince, Person } from "@/lib/api";
import { useLoadReveal } from "@/lib/gsap";
import { formatBirth } from "@/lib/format";
import { WX_OF_GAN, wxEl } from "@/components/wuxing";
import BirthForm from "@/components/BirthForm";

interface PersonCard extends Person {
  latest_chart?: { id: number; pillars: string[] };
}

/** 关系角标 → demo badge 配色（自己/家人/朋友，其余中性描边） */
function relBadge(rel: string) {
  if (rel === "本人") return { cls: "badge-self", text: "自己" };
  if (rel === "家人") return { cls: "badge-family", text: "家人" };
  if (rel === "朋友") return { cls: "badge-friend", text: "朋友" };
  return null;
}

export default function HomePage() {
  const revealRef = useLoadReveal<HTMLDivElement>();
  const formRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [persons, setPersons] = useState<PersonCard[] | null>(null);
  const [provinces, setProvinces] = useState<CityProvince[]>([]);
  const [preselectId, setPreselectId] = useState<number | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("person");
    if (q) setPreselectId(+q);
    api.get<Person[]>("/api/person").then(async (list) => {
      const withCharts = await Promise.all(
        list.map(async (p) => {
          try {
            const charts = await api.get<
              { id: number; system: string; summary: { 四柱: Record<string, string> } }[]
            >(`/api/chart/person/${p.id}/all`);
            // 「命盘」卡片只认八字盘：紫微等 custom chart 存库后排在最新，不能拿来做八字卡片入口
            const latest = charts.find((c) => c.system === "bazi");
            return {
              ...p,
              latest_chart: latest
                ? { id: latest.id, pillars: Object.values(latest.summary?.四柱 ?? {}) }
                : undefined,
            };
          } catch {
            return { ...p } as PersonCard;
          }
        })
      );
      setPersons(withCharts);
    });
    api.get<CityProvince[]>("/api/cities").then(setProvinces).catch(() => {});
  }, []);

  function gotoForm() {
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function repai(id: number) {
    setPreselectId(id);
    gotoForm();
  }

  return (
    <div ref={revealRef}>
      <main className="max-w-[1180px] 2xl:max-w-[1320px] mx-auto px-[var(--space-md)] md:px-[28px] pt-[32px] pb-[80px]">
        {/* ── Hero（demo .mls-hero） ─────────────────── */}
        <div className="flex justify-between items-end mb-[28px] gap-[20px] flex-wrap">
          <h1 className="!text-[1.625rem]" data-reveal>我的命盘</h1>
          <span className="tag">
            <span className="w-[5px] h-[5px] rounded-full inline-block" style={{ background: "var(--wood)" }} />
            历法口径 v1 · lunar-python
          </span>
        </div>

        {/* ── 双栏（demo .home-grid：380px 表单 | 人物网格） ── */}
        <div className="grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-[24px] items-start">
          <div ref={formRef}>
            <BirthForm
              provinces={provinces}
              persons={persons}
              preselectId={preselectId}
              onPreselectDone={() => setPreselectId(null)}
            />
          </div>

          <div data-reveal>
            <div className="flex justify-between items-center mb-[14px]">
              <h3 className="!text-[0.9375rem]">已存盘人物</h3>
              <span className="text-[0.8125rem] text-[var(--ink-light)]">
                {persons === null ? "读取中…" : `${persons.length} 位`}
              </span>
            </div>

            {persons !== null && persons.length === 0 && (
              <div className="panel p-[var(--space-lg)] text-center text-[0.875rem] text-[var(--ink-light)]">
                还没有档案。填左侧出生信息，排出第一张盘。
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-[14px]">
              {persons?.map((p) => {
                const rel = p.relation ? relBadge(p.relation) : null;
                const rizhu = p.latest_chart?.pillars[2]?.[0];
                const rizhuWx = rizhu ? WX_OF_GAN[rizhu] : undefined;
                const shellCls =
                  "panel panel-hover block overflow-hidden cursor-pointer no-underline text-inherit bg-[var(--panel)]";
                const body = (
                  <>
                    {/* 头部色带：日主五行浅底（无盘用中性底） */}
                    <div
                      className="px-[16px] py-[10px] flex items-center justify-between gap-[8px] border-b border-[var(--border-soft)]"
                      style={{ background: rizhuWx ? `var(--${wxEl(rizhuWx)}-bg)` : "var(--surface-container)" }}
                    >
                      <div className="flex items-center gap-[8px] min-w-0">
                        <span className="font-display text-[1.0625rem] font-semibold text-[var(--ink)] truncate">
                          {p.name}
                        </span>
                        <span className="badge shrink-0">{p.gender === "male" ? "乾造" : "坤造"}</span>
                        {p.owner_username && p.is_owner === false && (
                          <span className="tag shrink-0" title={`由 ${p.owner_username} 共享`}>共享</span>
                        )}
                      </div>
                      {rel ? (
                        <span className={`badge ${rel.cls} shrink-0`}>{rel.text}</span>
                      ) : p.relation ? (
                        <span className="badge shrink-0">{p.relation}</span>
                      ) : null}
                    </div>

                    <div className="p-[14px_16px] flex flex-col gap-[10px]">
                      {/* 四柱：带年月日时列标 */}
                      {p.latest_chart ? (
                        <div className="grid grid-cols-4 gap-[6px]">
                          {p.latest_chart.pillars.map((gz, i) => (
                            <div key={i} className="flex flex-col items-center gap-[3px]">
                              <span className="text-[0.6875rem] text-[var(--ink-light)] leading-none">
                                {["年", "月", "日", "时"][i]}
                              </span>
                              <span className={`mini-pill el-${wxEl(WX_OF_GAN[gz[0]])} text-[0.8125rem]`}>{gz}</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="border border-dashed border-[var(--border)] rounded-[6px] py-[10px] text-center text-[0.8125rem] text-[var(--ink-light)]">
                          暂无命盘 · 点击补排
                        </div>
                      )}

                      {/* 底部：日主 + 出生信息 + 操作 */}
                      <div className="flex items-center gap-[10px] pt-[10px] border-t border-[var(--border-soft)] text-[0.8125rem]">
                        {rizhu && rizhuWx && (
                          <span className="font-display font-semibold shrink-0" style={{ color: `var(--${wxEl(rizhuWx)})` }}>
                            {rizhu}{rizhuWx}
                          </span>
                        )}
                        <span className="text-[var(--ink-light)] truncate">
                          {p.birth_profile ? formatBirth(p.birth_profile) : "出生信息待补"}
                        </span>
                        <span
                          role="button"
                          tabIndex={0}
                          className="text-[var(--brand)] cursor-pointer shrink-0 ml-auto"
                          onClick={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            repai(p.id);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.stopPropagation();
                              repai(p.id);
                            }
                          }}
                        >
                          再排一盘
                        </span>
                        {/* 嵌套交互位：整卡已是 <a>，内层用 span[role=button] 导航（HTML 不允许 a 套 a） */}
                        <span
                          role="button"
                          tabIndex={0}
                          className="text-[var(--ink-light)] cursor-pointer shrink-0"
                          onClick={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            router.push(`/profile?person=${p.id}`);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.stopPropagation();
                              router.push(`/profile?person=${p.id}`);
                            }
                          }}
                        >
                          档案
                        </span>
                      </div>
                    </div>
                  </>
                );
                return p.latest_chart ? (
                  <Link key={p.id} href={`/chart/${p.latest_chart.id}`} className={shellCls}>
                    {body}
                  </Link>
                ) : (
                  <div
                    key={p.id}
                    role="button"
                    tabIndex={0}
                    className={shellCls}
                    onClick={() => repai(p.id)}
                    onKeyDown={(e) => e.key === "Enter" && repai(p.id)}
                  >
                    {body}
                  </div>
                );
              })}

              {/* 新建占位（demo .p-card.addnew） */}
              <button
                type="button"
                onClick={gotoForm}
                className="panel p-[16px_18px] flex items-center justify-center flex-col gap-[6px] border-dashed text-[var(--ink-light)] hover:text-[var(--brand)] hover:border-[var(--brand)] bg-transparent cursor-pointer min-h-[140px]"
              >
                <span className="text-[1.375rem] leading-none">＋</span>
                <span className="text-[0.8125rem]">新建一条档案</span>
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
