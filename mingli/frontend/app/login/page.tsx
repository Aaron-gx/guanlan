"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import { useLoadReveal } from "@/lib/gsap";

export default function LoginPage() {
  const router = useRouter();
  const revealRef = useLoadReveal<HTMLDivElement>();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await api.post("/api/auth/login", { username, password });
      router.replace("/");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "登录失败，请检查服务");
      setLoading(false);
    }
  }

  return (
    <div ref={revealRef} className="mx-auto max-w-[380px] pt-[14vh] text-center">
      <div data-reveal>
        <h1 className="font-display !text-[var(--text-hero)] font-bold text-[var(--color-primary)] !tracking-[0.3em] !pl-[0.3em] m-0 mb-[var(--space-2xl)]">观澜</h1>
      </div>

      <form onSubmit={onSubmit} className="panel p-[var(--space-xl)] text-left" data-reveal>
        <label className="block mb-[var(--space-lg)]">
          <span className="block text-[var(--text-sm)] mb-[var(--space-xs)]">用户名</span>
          <input
            className="field"
            data-state={error ? "error" : undefined}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            required
          />
        </label>

        <label className="block mb-[var(--space-xl)]">
          <span className="block text-[var(--text-sm)] mb-[var(--space-xs)]">密码</span>
          <input
            className="field"
            type="password"
            data-state={error ? "error" : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </label>

        {error && (
          <p role="alert" className="text-[var(--text-sm)] text-[var(--color-danger)] mb-[var(--space-md)]">
            {error}
          </p>
        )}

        <button className="btn w-full" type="submit" disabled={loading} data-state={loading ? "loading" : undefined}>
          {loading ? "验证中…" : "进入观澜"}
        </button>

        <p className="mt-[var(--space-lg)] mb-0 text-[var(--text-xs)] text-[var(--color-ink-2)] leading-relaxed">
          初始账号 <code>master</code> / <code>admin</code>，上线前请修改。所有数据只存本地。
        </p>
      </form>
    </div>
  );
}
