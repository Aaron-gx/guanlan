"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { api, CityProvince, Person } from "@/lib/api";
import { useLoadReveal } from "@/lib/gsap";
import { WX_OF_GAN, wxEl, WX_HEX } from "@/components/wuxing";
import PersonForm from "@/components/PersonForm";

interface PersonCard extends Person {
  chart_count: number;
  latest_chart_id: number | null;
  pillars?: string[]; // 最新命盘四柱（如 ["丁亥","丙午","乙亥","甲申"]），无盘为空
}

/** 人物 IP 形象（public/ip）：按关系分配 —— 本人→捧盘大师，子女孩童→孩童，其余→书生。 */
function ipOf(p: Person): string {
  const rel = p.relation ?? "";
  if (/[子女孩娃儿宝]/.test(rel)) return "/ip/B2_child_woodgreen_ochre.png";
  if (rel === "本人" || rel === "") return "/ip/A1_master_inkgreen_gold.png";
  return "/ip/C1_scribe_inkgreen_gold.png";
}

export default function ProfilePage() {
  const revealRef = useLoadReveal<HTMLDivElement>();
  const [persons, setPersons] = useState<PersonCard[] | null>(null);
  const [provinces, setProvinces] = useState<CityProvince[]>([]);
  const [editing, setEditing] = useState<Person | null>(null);
  const [adding, setAdding] = useState(false);
  const [confirmDel, setConfirmDel] = useState<PersonCard | null>(null);
  const [err, setErr] = useState("");
  // 多用户：当前用户（卡片归属标识用；共享管理集中在「设置 → 亲属共享」）
  const [me, setMe] = useState<{ username: string; role: string } | null>(null);

  async function setPrimary(p: PersonCard) {
    try {
      await api.post(`/api/person/${p.id}/set-primary`, {});
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "设置失败");
    }
  }

  async function load() {
    try {
      const list = await api.get<Person[]>("/api/person");
      const cards = await Promise.all(
        list.map(async (p) => {
          try {
            const charts = await api.get<
              { id: number; summary?: { 四柱?: Record<string, string> } }[]
            >(`/api/chart/person/${p.id}/all`);
            return {
              ...p,
              chart_count: charts.length,
              latest_chart_id: charts[0]?.id ?? null,
              pillars: charts[0]?.summary?.四柱 ? Object.values(charts[0].summary.四柱) : undefined,
            };
          } catch {
            return { ...p, chart_count: 0, latest_chart_id: null };
          }
        })
      );
      setPersons(cards);
    } catch (e) {
      setErr(String((e as Error).message ?? e));
    }
    api.get<{ username: string; role: string }>("/api/auth/me").then(setMe).catch(() => {});
  }

  useEffect(() => {
    load();
    api.get<CityProvince[]>("/api/cities").then(setProvinces).catch(() => {});
    // 首页「档案操作」入口：/?person= 或 /profile?person= 直接进入编辑
    const q = new URLSearchParams(window.location.search).get("person");
    if (q) setPendingEdit(+q);
  }, []);

  // 等 persons 就绪后应用 ?person= 的编辑请求
  const [pendingEdit, setPendingEdit] = useState<number | null>(null);
  useEffect(() => {
    if (pendingEdit == null || persons === null) return;
    const p = persons.find((x) => x.id === pendingEdit);
    if (p) {
      setAdding(false);
      setEditing(p);
    }
    setPendingEdit(null);
  }, [pendingEdit, persons]);

  const showForm = adding || editing != null;

  // 模态框打开时：ESC 关闭 + 锁背景滚动
  useEffect(() => {
    if (!showForm && !confirmDel) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (confirmDel) setConfirmDel(null);
      else closeForm();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showForm, confirmDel]);

  function startAdd() {
    setEditing(null);
    setAdding(true);
  }

  function startEdit(p: PersonCard) {
    setAdding(false);
    setEditing(p);
  }

  function closeForm() {
    setAdding(false);
    setEditing(null);
  }

  async function onSaved(personId: number) {
    closeForm();
    await load();
    document.getElementById(`person-${personId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  async function remove() {
    const p = confirmDel;
    if (!p) return;
    setErr("");
    try {
      await api.delete(`/api/person/${p.id}`);
      setConfirmDel(null);
      await load();
    } catch (e) {
      setErr(String((e as Error).message ?? e));
      setConfirmDel(null);
    }
  }

  return (
    <div ref={revealRef}>
      <main className="w-full max-w-[1180px] 2xl:max-w-[1320px] mx-auto px-[var(--space-md)] md:px-[28px] py-[var(--space-xl)] md:py-[var(--space-3xl)] flex flex-col gap-[var(--space-xl)]">
        {/* 页头 */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-[var(--space-md)]" data-reveal>
          <h1 className="!text-[1.625rem] font-display font-semibold text-[var(--color-primary)] m-0">个人档案</h1>
          <button className="btn whitespace-nowrap" onClick={startAdd}>
            <span className="ms-icon" style={{ fontSize: 18 }}>add</span>
            添加档案
          </button>
        </div>

        {err && <div className="alert" role="alert">{err}</div>}

        {persons === null && (
          <p className="text-[var(--text-sm)] text-[var(--color-ink-3)]">读取档案中…</p>
        )}

        {persons !== null && persons.length === 0 && !showForm && (
          <button
            type="button"
            onClick={startAdd}
            className="border-2 border-dashed border-[var(--color-border-strong)] rounded-[var(--radius-xl)] p-[var(--space-2xl)] flex flex-col items-center justify-center gap-[var(--space-xs)] hover:border-[var(--color-primary)] hover:bg-[var(--color-surface-2)] cursor-pointer bg-transparent"
            data-reveal
          >
            <span className="w-16 h-16 rounded-full bg-[var(--color-surface)] flex items-center justify-center text-[var(--color-primary)] shadow-[var(--shadow-sm)]">
              <span className="ms-icon" style={{ fontSize: 32 }}>add</span>
            </span>
            <span className="text-[var(--text-base)] text-[var(--color-primary)] font-medium">添加第一个档案</span>
            <span className="data-mono text-[var(--color-ink-3)]" style={{ fontSize: "var(--text-xs)" }}>支持公历/农历出生信息与真太阳时参数</span>
          </button>
        )}

        {/* 档案卡片网格（竖版长方形卡：五行浅底头部区 → 纵向信息 → 底部双按钮） */}
        {persons && persons.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-[18px]" data-reveal>
            {persons.map((p) => {
              const b = p.birth_profile;
              const pillars = p.pillars ?? [];
              const rizhuGan = pillars[2]?.[0];
              const rizhuWx = rizhuGan ? WX_OF_GAN[rizhuGan] : null;
              const rel =
                p.relation === "本人" ? "badge-self" : p.relation === "家人" ? "badge-family" : p.relation === "朋友" ? "badge-friend" : "";
              return (
                <div key={p.id} id={`person-${p.id}`} className="panel panel-hover flex flex-col overflow-hidden">
                  {/* 顶部姓名条（紧凑） */}
                  <div className="pt-[14px] pb-[10px] px-[16px] flex flex-col items-center gap-[6px] border-b border-[var(--border-soft)]">
                    <div className="text-[1.0625rem] font-semibold leading-[1.2] text-[var(--ink)]" style={{ fontFamily: "var(--font-display)" }}>
                      {p.name}
                    </div>
                    <div className="flex items-center gap-[6px] flex-wrap justify-center">
                      <span className="badge">{p.gender === "male" ? "乾造" : "坤造"}</span>
                      {p.relation && <span className={`badge ${rel}`}>{p.relation === "本人" ? "自己" : p.relation}</span>}
                      {p.is_primary && (
                        <span className="badge" style={{ background: "var(--brand)", color: "var(--on-brand)", borderColor: "transparent" }} title="全站默认以此档案计算">
                          ★ 主档案
                        </span>
                      )}
                      {me && p.owner_username && p.owner_username !== me.username && (
                        <span className="tag" title={`由 ${p.owner_username} 共享`}>共享 · {p.owner_username}</span>
                      )}
                    </div>
                  </div>

                  {/* 中央舞台：白底 + 大幅 IP 立绘（透明抠图直接融入卡面，视觉中心） */}
                  <div className="relative flex-1 min-h-[216px] flex items-end justify-center pb-[8px] pt-[16px]">
                    {p.is_owner !== false && (
                      <button
                        type="button"
                        onClick={() => setConfirmDel(p)}
                        aria-label="删除档案"
                        title="删除档案"
                        className="absolute right-[8px] top-[8px] w-[28px] h-[28px] flex items-center justify-center text-[var(--ink-light)] hover:text-[var(--fire)] bg-[var(--brand-light)] hover:bg-white border-none cursor-pointer rounded-full"
                      >
                        <span className="ms-icon" style={{ fontSize: 15 }}>delete</span>
                      </button>
                    )}

                    {/* 展台椭圆（脚下，日主五行色 28% 混白） */}
                    <div
                      aria-hidden
                      className="absolute bottom-[10px] left-1/2 -translate-x-1/2 w-[140px] h-[20px] rounded-[50%] blur-[4px]"
                      style={{ background: `color-mix(in srgb, ${rizhuWx ? WX_HEX[rizhuWx] : "#1e3a34"} 28%, #ffffff)` }}
                    />

                    <div className="relative w-[196px] h-[196px] drop-shadow-[0_8px_12px_rgba(26,60,52,0.14)] select-none pointer-events-none">
                      <Image
                        src={ipOf(p)}
                        alt={p.name}
                        width={1316}
                        height={1316}
                        draggable={false}
                        className="w-full h-full object-contain"
                      />
                    </div>
                  </div>

                  {/* 底部信息区：出生信息 / 四柱 / 摘要 / 按钮 */}
                  <div className="flex flex-col gap-[10px] p-[14px_16px]">
                    <div className="flex items-center gap-[8px] text-[0.78125rem] text-[var(--ink)] min-w-0">
                      <span className="ms-icon text-[var(--ink-light)] shrink-0" style={{ fontSize: 15 }}>calendar_today</span>
                      <span className="truncate">
                        {b
                          ? `${b.calendar_type === "lunar" ? "农历" : "公历"} ${b.year}-${String(b.month).padStart(2, "0")}-${String(b.day).padStart(2, "0")} ${String(b.hour).padStart(2, "0")}:${String(b.minute).padStart(2, "0")}`
                          : "未记录出生信息"}
                      </span>
                      {b?.is_leap_month && <span className="tag shrink-0">闰月</span>}
                    </div>
                    <div className="flex items-center gap-[8px] text-[0.78125rem] text-[var(--ink)] min-w-0">
                      <span className="ms-icon text-[var(--ink-light)] shrink-0" style={{ fontSize: 15 }}>location_on</span>
                      <span className="truncate">
                        {b?.birth_place || (b?.longitude != null ? `东经 ${b.longitude}°` : "未填出生地")}
                      </span>
                      {b?.longitude != null && <span className="tag shrink-0">真太阳时</span>}
                    </div>

                    <div>
                      {pillars.length ? (
                        <div className="flex gap-[6px] flex-wrap">
                          {pillars.map((gz, i) => (
                            <span key={i} className={`mini-pill el-${wxEl(WX_OF_GAN[gz[0]])}`}>
                              {gz}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <div className="border border-dashed border-[var(--border)] rounded-[6px] py-[6px] text-center text-[0.71875rem] text-[var(--ink-light)]">
                          暂无命盘
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-[12px] text-[0.71875rem] text-[var(--ink-light)] flex-wrap">
                      {rizhuGan && (
                        <span>
                          日主 <b className={`font-semibold el-${wxEl(rizhuWx ?? "土")}-t`}>{rizhuGan}{WX_OF_GAN[rizhuGan]}</b>
                        </span>
                      )}
                      {p.chart_count > 0 && <span>{p.chart_count} 盘</span>}
                      {p.note && (
                        <span className="truncate max-w-[160px]" title={p.note}>
                          {p.note}
                        </span>
                      )}
                    </div>


                    {/* 双按钮 + 主档案设置 */}
                    <div className="flex gap-[8px] pt-[4px]">
                      <Link
                        href={p.latest_chart_id != null ? `/chart/${p.latest_chart_id}` : `/?person=${p.id}`}
                        className="flex-1 h-[38px] rounded-[8px] bg-[var(--brand)] text-[var(--on-brand)] text-[0.78125rem] tracking-[0.05em] no-underline flex items-center justify-center gap-[5px] hover:bg-[var(--brand-dark)]"
                      >
                        {p.latest_chart_id != null ? "查看命盘" : "去排盘"}
                        <span className="ms-icon" style={{ fontSize: 14 }}>arrow_forward</span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => startEdit(p)}
                        className="flex-1 h-[38px] rounded-[8px] bg-[var(--panel)] border border-[var(--brand)] text-[var(--brand)] text-[0.78125rem] tracking-[0.05em] cursor-pointer hover:bg-[var(--brand-light)]"
                      >
                        编辑档案
                      </button>
                      {p.is_owner !== false && !p.is_primary && (
                        <button
                          type="button"
                          onClick={() => setPrimary(p)}
                          title="设为主档案（本人）：全站默认以此档案计算"
                          aria-label="设为主档案"
                          className="w-[38px] h-[38px] rounded-[8px] bg-[var(--panel)] border border-[var(--border)] text-[var(--ink-light)] cursor-pointer hover:text-[var(--brand)] hover:border-[var(--brand)] flex items-center justify-center"
                        >
                          <span className="ms-icon" style={{ fontSize: 17 }}>star</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {/* 快速添加占位卡（竖版同构） */}
            {!showForm && (
              <button
                type="button"
                onClick={startAdd}
                className="panel p-[16px_18px] flex items-center justify-center flex-col gap-[8px] border-dashed text-[var(--ink-light)] hover:text-[var(--brand)] hover:border-[var(--brand)] bg-transparent cursor-pointer min-h-[320px]"
              >
                <div
                  className="w-[56px] h-[56px] rounded-full bg-[var(--brand-light)] flex items-center justify-center text-[var(--brand)] text-[1.5rem]"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  ＋
                </div>
                <span className="text-[0.8125rem]">新建一条档案</span>
                <span className="text-[0.6875rem]">出生信息一次记录，排盘自动回填</span>
              </button>
            )}
          </div>
        )}

      </main>

      {/* 添加 / 编辑模态框 */}
      {showForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-[var(--space-md)]"
          style={{ background: "rgba(26, 42, 38, 0.35)" }}
          role="dialog"
          aria-modal="true"
          aria-label={editing ? `编辑档案 ${editing.name}` : "添加档案"}
          onClick={closeForm}
        >
          <div
            className="panel w-full max-w-[680px] max-h-[86vh] overflow-y-auto relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={closeForm}
              aria-label="关闭"
              className="absolute right-[10px] top-[10px] w-[32px] h-[32px] flex items-center justify-center text-[var(--ink-light)] hover:text-[var(--ink)] bg-transparent border border-[var(--border)] rounded-full cursor-pointer"
            >
              <span className="ms-icon" style={{ fontSize: 16 }}>close</span>
            </button>
            {provinces.length > 0 ? (
              <PersonForm
                key={editing?.id ?? "new"}
                provinces={provinces}
                initial={editing}
                onSaved={onSaved}
                onCancel={closeForm}
              />
            ) : (
              <p className="text-[var(--text-sm)] text-[var(--color-ink-3)] p-[var(--space-lg)] m-0">城市表加载中…</p>
            )}
          </div>
        </div>
      )}

      {/* 删除确认弹层 */}
      {confirmDel && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-[var(--space-md)]"
          style={{ background: "rgba(26, 42, 38, 0.35)" }}
          role="dialog"
          aria-modal="true"
          aria-label={`确认删除 ${confirmDel.name}`}
          onClick={() => setConfirmDel(null)}
        >
          <div
            className="panel w-full max-w-[400px] p-[var(--space-lg)] flex flex-col gap-[var(--space-md)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-[var(--space-sm)]">
              <span
                className="w-[36px] h-[36px] rounded-full flex items-center justify-center shrink-0"
                style={{ background: "var(--fire-bg)", color: "var(--fire)" }}
              >
                <span className="ms-icon" style={{ fontSize: 19 }}>delete</span>
              </span>
              <b className="font-display text-[var(--text-lg)] text-[var(--ink)] m-0">删除档案</b>
            </div>
            <p className="m-0 text-[var(--text-sm)] text-[var(--color-ink-2)] leading-relaxed">
              删除后「{confirmDel.name}」不再出现在档案与列表中，已排的命盘与解读保留可溯。确定删除？
            </p>
            <div className="flex justify-end gap-[var(--space-sm)] mt-[var(--space-2xs)]">
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmDel(null)}>
                取消
              </button>
              <button
                type="button"
                className="btn"
                style={{ background: "var(--fire)" }}
                onClick={remove}
              >
                确认删除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
