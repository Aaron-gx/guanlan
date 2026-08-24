"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";

/** 顶栏：高频入口平铺 + 相似功能分组下拉（推命/占卜/择吉/研究）。
 * 下拉菜单经 portal 渲染到 body 并用 fixed 定位——
 * 导航容器在窄屏是 overflow-x 滚动，absolute 子菜单会被裁剪。 */

type PlainTab = { href: string; key: string };
type TabGroup = { key: string; items: PlainTab[] };

const PLAIN_TABS: PlainTab[] = [
  { href: "/", key: "nav.paipan" },
  { href: "/daily", key: "nav.daily" },
];

const GROUPS: TabGroup[] = [
  {
    key: "nav.group.ming",
    items: [
      { href: "/heming", key: "nav.heming" },
      { href: "/ziwei", key: "nav.ziwei" },
      { href: "/kline", key: "nav.kline" },
    ],
  },
  {
    key: "nav.group.bu",
    items: [
      { href: "/liuyao", key: "nav.liuyao" },
      { href: "/meihua", key: "nav.meihua" },
      { href: "/qimen", key: "nav.qimen" },
    ],
  },
  {
    key: "nav.group.zeji",
    items: [
      { href: "/zeri", key: "nav.zeri" },
      { href: "/fengshui", key: "nav.fengshui" },
    ],
  },
  {
    key: "nav.group.research",
    items: [
      { href: "/profile", key: "nav.profile" },
      { href: "/cases", key: "nav.cases" },
      { href: "/verify", key: "nav.verify" },
      { href: "/guide", key: "nav.guide" },
    ],
  },
];

const SETTINGS_TAB: PlainTab = { href: "/settings", key: "nav.settings" };

function tabActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

type Translate = (key: string) => string;

/** 分组下拉：按钮留在滚动容器内，菜单 portal 到 body。
 * 桌面鼠标悬停展开（150ms 延迟收起，允许斜向移入菜单）；触屏仍可点击展开。 */
function NavGroup({
  group,
  pathname,
  t,
  open,
  onToggle,
  onClose,
  onHoverOpen,
  onHoverLeave,
}: {
  group: TabGroup;
  pathname: string;
  t: Translate;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onHoverOpen: () => void;
  onHoverLeave: () => void;
}) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useEffect(() => {
    if (!open || !btnRef.current) return;
    const r = btnRef.current.getBoundingClientRect();
    setPos({ left: Math.min(r.left, window.innerWidth - 168), top: r.bottom + 6 });
  }, [open]);

  const active = group.items.some((it) => tabActive(pathname, it.href));

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={onToggle}
        onMouseEnter={onHoverOpen}
        onMouseLeave={onHoverLeave}
        className="flex items-center gap-[1px] px-[13px] py-[7px] text-[0.875rem] rounded-[6px] whitespace-nowrap border-none cursor-pointer"
        style={active ? { background: "var(--brand)", color: "var(--on-brand)" } : { background: "transparent", color: "var(--brand)" }}
      >
        {t(group.key)}
        <span className="ms-icon" style={{ fontSize: 15, transform: open ? "rotate(180deg)" : undefined }}>
          expand_more
        </span>
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            role="menu"
            aria-label={t(group.key)}
            onMouseEnter={onHoverOpen}
            onMouseLeave={onHoverLeave}
            style={{ position: "fixed", left: pos.left, top: pos.top, zIndex: 60, minWidth: 150 }}
            className="panel !py-[5px] flex flex-col"
          >
            {group.items.map((it) => {
              const itemActive = tabActive(pathname, it.href);
              return (
                <Link
                  key={it.href}
                  href={it.href}
                  role="menuitem"
                  onClick={onClose}
                  className="mx-[5px] px-[12px] py-[8px] text-[0.875rem] rounded-[6px] whitespace-nowrap no-underline"
                  style={itemActive ? { background: "var(--brand-light)", color: "var(--brand)", fontWeight: 600 } : { color: "var(--ink)" }}
                >
                  {t(it.key)}
                </Link>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}

/**
 * 应用导航壳（demo .mls-topbar）：
 * 品牌标识（觀 印章 + 观澜）+ 胶囊 Tab（高频平铺 + 四组分下拉），窄屏 Tab 横向滚动。
 * 登录页不渲染导航。
 */
export default function Nav() {
  const pathname = usePathname();
  const { locale, setLocale, t } = useLocale();
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const hoverCloseTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  if (pathname === "/login") return null;

  function cancelHoverClose() {
    clearTimeout(hoverCloseTimer.current);
  }
  function hoverOpen(key: string) {
    cancelHoverClose();
    setOpenGroup(key);
  }
  function hoverLeave() {
    cancelHoverClose();
    hoverCloseTimer.current = setTimeout(() => setOpenGroup(null), 150);
  }
  useEffect(() => () => clearTimeout(hoverCloseTimer.current), []);

  function logout() {
    api.post("/api/auth/logout", {}).finally(() => {
      location.href = "/login";
    });
  }

  return (
    <header className="sticky top-0 z-50 print:hidden bg-[var(--bg)] border-b border-[var(--border)]">
      {/* 关闭下拉：外部点击（非分组按钮）/ESC/滚动/路由变化 */}
      <CloseGroupEffects openGroup={openGroup} setOpenGroup={setOpenGroup} pathname={pathname} />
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
              {t("app.name")}
            </span>
            <span className="block text-[0.75rem] text-[var(--ink-light)] tracking-[1px] mt-[1px]">
              {t("app.subtitle")}
            </span>
          </span>
        </Link>

        <div className="flex items-center gap-[var(--space-sm)] min-w-0">
          <nav
            aria-label="主导航"
            className="flex items-center gap-[2px] bg-[var(--brand-light)] p-[3px] rounded-[8px] overflow-x-auto no-scrollbar"
          >
            {PLAIN_TABS.map((tab) => {
              const active = tabActive(pathname, tab.href);
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  className="px-[13px] py-[7px] text-[0.875rem] rounded-[6px] whitespace-nowrap no-underline"
                  style={active ? { background: "var(--brand)", color: "var(--on-brand)" } : { color: "var(--brand)" }}
                >
                  {t(tab.key)}
                </Link>
              );
            })}
            {GROUPS.map((g) => (
              <NavGroup
                key={g.key}
                group={g}
                pathname={pathname}
                t={t}
                open={openGroup === g.key}
                onToggle={() => setOpenGroup(openGroup === g.key ? null : g.key)}
                onClose={() => setOpenGroup(null)}
                onHoverOpen={() => hoverOpen(g.key)}
                onHoverLeave={hoverLeave}
              />
            ))}
            {(() => {
              const active = tabActive(pathname, SETTINGS_TAB.href);
              return (
                <Link
                  href={SETTINGS_TAB.href}
                  className="px-[13px] py-[7px] text-[0.875rem] rounded-[6px] whitespace-nowrap no-underline"
                  style={active ? { background: "var(--brand)", color: "var(--on-brand)" } : { color: "var(--brand)" }}
                >
                  {t(SETTINGS_TAB.key)}
                </Link>
              );
            })()}
          </nav>
          <Link
            href="/search"
            aria-label={t("nav.search")}
            title={t("nav.search")}
            className="shrink-0 p-2 text-[var(--ink-light)] hover:text-[var(--brand)]"
          >
            <span className="ms-icon" style={{ fontSize: 18 }}>search</span>
          </Link>
          <button
            onClick={() => setLocale(locale === "zh" ? "en" : "zh")}
            aria-label="切换语言 / Switch language"
            title={locale === "zh" ? "Switch to English" : "切换到中文"}
            className="shrink-0 px-[8px] py-[4px] rounded-[6px] border border-[var(--border)] bg-transparent cursor-pointer text-[0.75rem] text-[var(--ink-light)] hover:text-[var(--brand)]"
          >
            {locale === "zh" ? "EN" : "中"}
          </button>
          <button
            onClick={logout}
            aria-label={t("nav.logout")}
            title={t("nav.logout")}
            className="shrink-0 p-2 bg-transparent border-none cursor-pointer text-[var(--ink-light)] hover:text-[var(--brand)]"
          >
            <span className="ms-icon" style={{ fontSize: 18 }}>logout</span>
          </button>
        </div>
      </div>
    </header>
  );
}

/** 下拉关闭时机统一收拢（路由变化/ESC/滚动/点击组外区域）。 */
function CloseGroupEffects({
  openGroup,
  setOpenGroup,
  pathname,
}: {
  openGroup: string | null;
  setOpenGroup: (v: string | null) => void;
  pathname: string;
}) {
  useEffect(() => {
    setOpenGroup(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);
  useEffect(() => {
    if (!openGroup) return;
    const onDown = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      // 菜单内部（含菜单项链接）不在此关闭：链接由自身 onClick 关闭并跳转
      if (!el?.closest?.('button[aria-haspopup="menu"]') && !el?.closest?.('[role="menu"]')) setOpenGroup(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenGroup(null);
    };
    const close = () => setOpenGroup(null);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openGroup]);
  return null;
}
