"use client";

/** 亲属共享管理：按用户选择授权模式（不共享 / 全部档案 / 自选档案）。 */

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";

interface ShareSettingsData {
  usernames: string[];
  persons: { id: number; name: string }[];
  grantees: { username: string; all: boolean; person_ids: number[] }[];
}

type Mode = "none" | "all" | "partial";

function modeOf(g: { all: boolean; person_ids: number[] } | undefined): Mode {
  if (!g) return "none";
  if (g.all) return "all";
  if (g.person_ids.length) return "partial";
  return "none";
}

const MODES: [Mode, string][] = [
  ["none", "不共享"],
  ["all", "全部档案"],
  ["partial", "自选档案"],
];

export default function ShareSettings() {
  const [data, setData] = useState<ShareSettingsData | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  // 本地选中模式：用户点"自选档案"后即使还没勾任何档案，面板也要保持展开
  // （服务端没有勾选记录时派生模式会回弹到"不共享"，这里是显式覆盖）
  const [picked, setPicked] = useState<Record<string, Mode>>({});

  const load = useCallback(() => {
    api
      .get<ShareSettingsData>("/api/share/settings")
      .then(setData)
      .catch((e) => setErr(String(e.message ?? e)));
  }, []);

  useEffect(load, [load]);

  async function switchMode(target: string, next: Mode, cur: Mode, curIds: number[]) {
    if (busy || next === cur) return;
    setBusy(true);
    setErr("");
    setPicked((m) => ({ ...m, [target]: next }));
    try {
      if (next === "all") {
        await api.post("/api/share/all", { username: target });
      } else if (next === "none") {
        if (cur === "all") await api.delete(`/api/share/all/${encodeURIComponent(target)}`);
        for (const pid of curIds) {
          await api.delete(`/api/person/${pid}/shares/${encodeURIComponent(target)}`);
        }
      } else {
        // partial：先撤"全部"，自选从空开始（后端切全部时已清自选）
        if (cur === "all") await api.delete(`/api/share/all/${encodeURIComponent(target)}`);
      }
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "操作失败");
    } finally {
      setBusy(false);
    }
  }

  async function togglePerson(target: string, pid: number, granted: boolean) {
    if (busy) return;
    setBusy(true);
    setErr("");
    try {
      if (granted) {
        await api.delete(`/api/person/${pid}/shares/${encodeURIComponent(target)}`);
      } else {
        await api.post(`/api/person/${pid}/shares`, { username: target });
      }
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "操作失败");
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return <div className="text-[var(--text-sm)] text-[var(--color-ink-3)]">{err || "读取中…"}</div>;
  }
  if (!data.usernames.length) {
    return <div className="text-[var(--text-sm)] text-[var(--color-ink-3)]">暂无其他账户</div>;
  }

  return (
    <div className="flex flex-col gap-[14px]">
      {err && <div className="alert" role="alert">{err}</div>}
      {data.grantees.map((g) => {
        const mode = picked[g.username] ?? modeOf(g);
        return (
          <div key={g.username} className="rounded-[8px] border border-[var(--color-border)] p-[12px_14px] flex flex-col gap-[8px]">
            <div className="flex items-center justify-between gap-[10px] flex-wrap">
              <span className="font-display text-[0.9375rem] text-[var(--color-ink)] flex items-center gap-[6px]">
                <span className="ms-icon text-[var(--color-primary)]" style={{ fontSize: 16 }} aria-hidden>person</span>
                {g.username}
              </span>
              <div className="flex gap-[2px] p-[2px] rounded-[6px]" style={{ background: "var(--brand-light)" }} role="group" aria-label={`${g.username} 共享模式`}>
                {MODES.map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={mode === m}
                    disabled={busy}
                    onClick={() => switchMode(g.username, m, mode, g.person_ids)}
                    className="px-[10px] py-[4px] rounded-[5px] text-[0.75rem] border-none cursor-pointer"
                    style={mode === m
                      ? { background: "var(--brand)", color: "var(--on-brand)" }
                      : { background: "transparent", color: "var(--brand)" }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {mode === "partial" && (
              <div className="flex flex-wrap gap-[6px] items-center">
                {data.persons.length ? (
                  data.persons.map((p) => {
                    const on = g.person_ids.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={on}
                        disabled={busy}
                        onClick={() => togglePerson(g.username, p.id, on)}
                        className="badge cursor-pointer"
                        style={on ? { background: "var(--brand)", color: "var(--on-brand)", borderColor: "transparent" } : undefined}
                      >
                        {p.name}{on ? " ✓" : ""}
                      </button>
                    );
                  })
                ) : (
                  <span className="text-[0.75rem] text-[var(--color-ink-3)]">暂无档案</span>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
