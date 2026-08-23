"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { api } from "@/lib/api";

/** 顶栏 Tab：demo 三段式 Tab 的全站扩展版（视觉规范 §4.1 全局壳层）。 */
const TABS: { href: string; label: string }[] = [
  { href: "/", label: "排盘" },
  { href: "/profile", label: "档案" },
  { href: "/daily", label: "今日" },
  { href: "/zeri", label: "择日" },
  { href: "/heming", label: "姻缘" },
  { href: "/ziwei", label: "紫微" },
  { href: "/liuyao", label: "六爻" },
  { href: "/meihua", label: "梅花" },
  { href: "/qimen", label: "奇门" },
  { href: "/fengshui", label: "风水" },
  { href: "/guide", label: "手册" },
  { href: "/verify", label: "验证本" },
  { href: "/settings", label: "设置" },
];

/**
 * 应用导航壳（demo .mls-topbar）：
 * 品牌标识（觀 印章 + 观澜）+ 胶囊 Tab 组（选中态墨绿实底），窄屏 Tab 横向滚动。
 * 登录页不渲染导航。
 */
export default function Nav() {
  const pathname = usePathname();
  if (pathname === "/login") return null;

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  async function logout() {
    try {
      await api.post("/api/auth/logout", {});
    } finally {
      location.href = "/login";
    }
  }

  return (
    <header className="sticky top-0 z-50 print:hidden bg-[var(--bg)] border-b border-[var(--border)]">
      <div className="max-w-[1180px] mx-auto px-[var(--space-md)] md:px-[28px] flex items-center justify-between gap-[var(--space-sm)] py-[13px] md:py-[16px]">
        <Link href="/" className="flex items-center gap-[10px] no-underline shrink-0">
          <span
            className="w-[30px] h-[30px] rounded-[3px] bg-[var(--brand)] text-[var(--on-brand)] flex items-center justify-center text-[0.9375rem]"
            style={{ fontFamily: "var(--font-display)" }}
          >
            觀
          </span>
          <span className="hidden sm:block leading-tight">
            <span
              className="block text-[1.0625rem] font-semibold text-[var(--ink)] tracking-[0.03em]"
              style={{ fontFamily: "var(--font-display)" }}
            >
              观澜
            </span>
            <span className="block text-[0.75rem] text-[var(--ink-light)] tracking-[1px] mt-[1px]">
              命理研究工作台
            </span>
          </span>
        </Link>

        <div className="flex items-center gap-[var(--space-sm)] min-w-0">
          <nav
            aria-label="主导航"
            className="flex gap-[2px] bg-[var(--brand-light)] p-[3px] rounded-[8px] overflow-x-auto no-scrollbar"
          >
            {TABS.map((t) => {
              const active = isActive(t.href);
              return (
                <Link
                  key={t.href}
                  href={t.href}
                  className="px-[13px] py-[7px] text-[0.875rem] rounded-[6px] whitespace-nowrap no-underline"
                  style={
                    active
                      ? { background: "var(--brand)", color: "var(--on-brand)" }
                      : { color: "var(--brand)" }
                  }
                >
                  {t.label}
                </Link>
              );
            })}
          </nav>
          <button
            onClick={logout}
            aria-label="退出登录"
            title="退出登录"
            className="shrink-0 p-2 bg-transparent border-none cursor-pointer text-[var(--ink-light)] hover:text-[var(--brand)]"
          >
            <span className="ms-icon" style={{ fontSize: 18 }}>logout</span>
          </button>
        </div>
      </div>
    </header>
  );
}
