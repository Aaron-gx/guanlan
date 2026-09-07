"use client";

import { FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api";

/** 用户管理（仅 admin 可见）：增删改用户、重置密码、调角色。 */

interface UserRow {
  id: number;
  username: string;
  role: string;
  created_at: string | null;
}

export default function UserAdmin({ meName }: { meName: string }) {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [err, setErr] = useState("");
  const [nuName, setNuName] = useState("");
  const [nuPw, setNuPw] = useState("");
  const [nuRole, setNuRole] = useState("user");
  const [busy, setBusy] = useState(false);
  const [resetId, setResetId] = useState<number | null>(null);
  const [resetPw, setResetPw] = useState("");
  const [confirmDel, setConfirmDel] = useState<UserRow | null>(null);

  async function refresh() {
    try {
      setUsers(await api.get<UserRow[]>("/api/auth/users"));
      setErr("");
    } catch (e) {
      setErr(String((e as Error).message ?? e));
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function add(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await api.post("/api/auth/users", { username: nuName, password: nuPw, role: nuRole });
      setNuName("");
      setNuPw("");
      setNuRole("user");
      await refresh();
    } catch (e2) {
      setErr(String((e2 as Error).message ?? e2));
    } finally {
      setBusy(false);
    }
  }

  async function toggleRole(u: UserRow) {
    setErr("");
    try {
      await api.patch(`/api/auth/users/${u.id}`, { role: u.role === "admin" ? "user" : "admin" });
      await refresh();
    } catch (e2) {
      setErr(String((e2 as Error).message ?? e2));
    }
  }

  async function savePassword(u: UserRow) {
    setErr("");
    try {
      await api.patch(`/api/auth/users/${u.id}`, { password: resetPw });
      setResetId(null);
      setResetPw("");
      await refresh();
    } catch (e2) {
      setErr(String((e2 as Error).message ?? e2));
    }
  }

  async function doDelete() {
    if (!confirmDel) return;
    setErr("");
    try {
      await api.delete(`/api/auth/users/${confirmDel.id}`);
      setConfirmDel(null);
      await refresh();
    } catch (e2) {
      setErr(String((e2 as Error).message ?? e2));
      setConfirmDel(null);
    }
  }

  const labelCls = "label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-2xs)]";

  return (
    <section className="panel p-[var(--space-lg)] flex flex-col gap-[var(--space-md)] lg:col-span-2" data-reveal>
      <div className="flex items-center gap-[var(--space-xs)] pb-[var(--space-xs)] border-b border-[var(--color-border)]">
        <span className="ms-icon text-[var(--color-primary)]">manage_accounts</span>
        <h2 className="!text-[var(--text-base)] m-0">用户管理</h2>
        <span className="badge ml-auto">{users.length} 个账号</span>
      </div>

      {/* 新增（手机竖排，平板起一行四列） */}
      <form onSubmit={add} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto_auto] gap-[var(--space-sm)] items-end">
        <label className="block">
          <span className={labelCls}>用户名</span>
          <input className="field" value={nuName} onChange={(e) => setNuName(e.target.value)}
            placeholder="2–24 个字符" minLength={2} maxLength={24} required />
        </label>
        <label className="block">
          <span className={labelCls}>初始密码</span>
          <input className="field" type="password" value={nuPw} onChange={(e) => setNuPw(e.target.value)}
            placeholder="6–64 位" minLength={6} maxLength={64} required />
        </label>
        <div>
          <span className={labelCls}>角色</span>
          <div className="segmented">
            <button type="button" onClick={() => setNuRole("user")} style={nuRole === "user" ? { background: "var(--brand)", color: "var(--on-brand)" } : undefined}>用户</button>
            <button type="button" onClick={() => setNuRole("admin")} style={nuRole === "admin" ? { background: "var(--brand)", color: "var(--on-brand)" } : undefined}>管理员</button>
          </div>
        </div>
        <button className="btn" disabled={busy} data-state={busy ? "loading" : undefined}>添加</button>
      </form>

      {err && <p role="alert" className="m-0 text-[var(--text-sm)] text-[var(--color-danger)]">{err}</p>}

      {/* 列表 */}
      <div className="flex flex-col">
        {users.map((u) => (
          <div key={u.id} className="flex flex-wrap items-center gap-[var(--space-sm)] py-[10px] border-t border-[var(--color-border)]">
            <b className="text-[0.9375rem] font-semibold">{u.username}</b>
            {u.username === meName && <span className="badge">当前登录</span>}
            <span className={`badge ${u.role === "admin" ? "badge-ai" : ""}`}>{u.role === "admin" ? "管理员" : "用户"}</span>
            <span className="text-[0.75rem] text-[var(--color-ink-3)]">
              {u.created_at ? new Date(u.created_at).toLocaleDateString("zh-CN") : ""}
            </span>
            <div className="flex gap-[var(--space-xs)] ml-auto">
              <button type="button" className="btn btn-ghost !h-8 text-[0.8125rem]"
                onClick={() => { setResetId(resetId === u.id ? null : u.id); setResetPw(""); }}>
                重置密码
              </button>
              <button type="button" className="btn btn-ghost !h-8 text-[0.8125rem]" onClick={() => toggleRole(u)}>
                {u.role === "admin" ? "降为用户" : "设为管理员"}
              </button>
              <button type="button" className="btn btn-ghost !h-8 text-[0.8125rem] !text-[var(--color-danger)]"
                onClick={() => setConfirmDel(u)} disabled={u.username === meName}>
                删除
              </button>
            </div>
            {resetId === u.id && (
              <div className="w-full flex flex-wrap gap-[var(--space-xs)] items-center pt-[6px]">
                <input className="field !h-9 flex-1 min-w-[160px]" type="password" value={resetPw}
                  onChange={(e) => setResetPw(e.target.value)} placeholder="新密码（6–64 位）" minLength={6} maxLength={64} />
                <button type="button" className="btn !h-9" onClick={() => savePassword(u)} disabled={resetPw.length < 6}>
                  保存新密码
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* 删除确认（自定义弹窗） */}
      {confirmDel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(26,42,38,0.35)" }} role="dialog" aria-modal="true">
          <div className="panel w-full max-w-[400px] p-[var(--space-lg)] flex flex-col gap-[var(--space-md)]">
            <div className="flex items-center gap-[var(--space-sm)]">
              <span className="w-[36px] h-[36px] rounded-full flex items-center justify-center bg-[var(--color-danger-tint)] text-[var(--color-danger)]">
                <span className="ms-icon">delete</span>
              </span>
              <div>
                <b className="block">删除用户「{confirmDel.username}」</b>
                <span className="text-[var(--text-sm)] text-[var(--color-ink-3)]">该账号将立即无法登录，操作不可撤销。</span>
              </div>
            </div>
            <div className="flex gap-[var(--space-sm)] justify-end">
              <button className="btn btn-ghost" onClick={() => setConfirmDel(null)}>取消</button>
              <button className="btn" style={{ background: "var(--color-danger)", borderColor: "var(--color-danger)" }} onClick={doDelete}>确认删除</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
