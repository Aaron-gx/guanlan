/** 动效封装 · 已全部停用（2026-08-23：用户要求全站删除所有动画）。
 * 保留四个钩子的签名以免各页改动；只返回 ref，不做任何动画。
 * 各处最终样式均由 CSS/内联样式直接给出，no-op 后不影响呈现。 */
"use client";

import { useRef } from "react";

export function useLoadReveal<T extends HTMLElement>(_deps: unknown[] = []) {
  const ref = useRef<T>(null);
  return ref;
}

export function usePillarReveal<T extends HTMLElement>(_deps: unknown[] = []) {
  const ref = useRef<T>(null);
  return ref;
}

export function useMeterGrow<T extends HTMLElement>(_deps: unknown[] = []) {
  const ref = useRef<T>(null);
  return ref;
}

export function useScrollRitual<T extends HTMLElement>(_deps: unknown[] = []) {
  const ref = useRef<T>(null);
  return ref;
}
