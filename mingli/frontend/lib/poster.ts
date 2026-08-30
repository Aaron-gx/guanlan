"use client";

/** 分享海报：Canvas 手绘生成 PNG（零依赖），含品牌头、四柱、迷你K线与峰谷摘要。 */

import type { KLineResponse, KLinePoint } from "@/lib/api";

const C = {
  bg: "#faf9f5",
  panel: "#ffffff",
  brand: "#1e3a34",
  brandLight: "#e8f0ee",
  ink: "#2a2a28",
  inkLight: "#6b6b66",
  border: "#e6e4dc",
  fire: "#c0392b",
};

export function downloadSharePoster(data: KLineResponse, points: KLinePoint[]) {
  const logo = new Image();
  logo.src = "/logo-256.png";
  logo.onload = () => drawPoster(data, points, logo);
  logo.onerror = () => drawPoster(data, points, null); // 加载失败退回印章字
}

function drawPoster(data: KLineResponse, points: KLinePoint[], logo: HTMLImageElement | null) {
  const W = 900;
  const H = 1200;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // 底
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);

  // 品牌头
  ctx.fillStyle = C.brand;
  ctx.fillRect(0, 0, W, 150);
  if (logo) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(78, 75, 34, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(logo, 44, 41, 68, 68);
    ctx.restore();
  } else {
    ctx.fillStyle = "#f4f1e8";
    ctx.font = "600 44px 'Noto Serif SC', serif";
    ctx.fillText("觀", 48, 78);
  }
  ctx.fillStyle = "#f4f1e8";
  ctx.font = "600 34px 'Noto Serif SC', serif";
  ctx.fillText("观澜 · 人生K线", 130, 76);
  ctx.font = "16px 'Noto Sans SC', sans-serif";
  ctx.fillStyle = "rgba(244,241,232,0.75)";
  ctx.fillText("命理研究工作台 · 像看股票一样看人生", 118, 108);

  // 人物卡
  const p = data.person;
  ctx.fillStyle = C.panel;
  roundRect(ctx, 40, 180, W - 80, 150, 10);
  ctx.fill();
  ctx.fillStyle = C.ink;
  ctx.font = "600 30px 'Noto Serif SC', serif";
  ctx.fillText(`${p?.name ?? "命主"}${p?.gender === "female" ? " · 坤造" : " · 乾造"}`, 72, 235);
  const pillars = Object.values(data.four_pillars ?? {}).join("  ");
  ctx.font = "24px 'Noto Serif SC', serif";
  ctx.fillStyle = C.brand;
  ctx.fillText(pillars, 72, 285);
  ctx.font = "14px 'Noto Sans SC', sans-serif";
  ctx.fillStyle = C.inkLight;
  ctx.fillText(`${data.engine_name} ${data.engine_version} · 口径 ${data.yearly.policy_version}`, 72, 312);

  // 迷你K线（年度收盘价）
  const px0 = 60, px1 = W - 60, py0 = 390, py1 = 880;
  ctx.fillStyle = C.panel;
  roundRect(ctx, 40, 360, W - 80, 550, 10);
  ctx.fill();
  ctx.fillStyle = C.ink;
  ctx.font = "600 20px 'Noto Serif SC', serif";
  ctx.fillText("流年运势 K线 · 1–100岁", 72, 400);

  const n = points.length || 1;
  const slot = (px1 - px0) / n;
  const candleW = Math.max(1.2, slot * 0.62);
  for (let i = 0; i < n; i++) {
    const q = points[i];
    const up = q.close >= q.open;
    const cx = px0 + slot * (i + 0.5);
    const yOf = (v: number) => py1 - (v / 100) * (py1 - py0);
    ctx.strokeStyle = up ? C.brand : C.fire;
    ctx.fillStyle = up ? C.brand : C.fire;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, yOf(q.high));
    ctx.lineTo(cx, yOf(q.low));
    ctx.stroke();
    const top = yOf(Math.max(q.open, q.close));
    const h = Math.max(1.5, Math.abs(yOf(q.open) - yOf(q.close)));
    if (up) ctx.fillRect(cx - candleW / 2, top, candleW, h);
    else ctx.strokeRect(cx - candleW / 2, top, candleW, h);
  }
  // 轴
  ctx.strokeStyle = C.border;
  ctx.lineWidth = 1;
  [0, 50, 100].forEach((v) => {
    const yy = py1 - (v / 100) * (py1 - py0);
    ctx.beginPath();
    ctx.moveTo(px0, yy);
    ctx.lineTo(px1, yy);
    ctx.stroke();
    ctx.fillStyle = C.inkLight;
    ctx.font = "12px 'Noto Sans SC', sans-serif";
    ctx.fillText(String(v), px0 - 22, yy + 4);
  });
  ctx.fillStyle = C.inkLight;
  ctx.fillText(String(points[0]?.year ?? ""), px0, py1 + 20);
  const midLabel = String(points[Math.floor(n / 2)]?.year ?? "");
  ctx.fillText(midLabel, (px0 + px1) / 2 - 14, py1 + 20);
  ctx.fillText(String(points[n - 1]?.year ?? ""), px1 - 34, py1 + 20);

  // 摘要
  const s = data.yearly.summary;
  ctx.fillStyle = C.brandLight;
  roundRect(ctx, 40, 930, W - 80, 160, 10);
  ctx.fill();
  ctx.fillStyle = C.brand;
  ctx.font = "600 22px 'Noto Serif SC', serif";
  ctx.fillText(`${s.theme} · 总均分 ${s.avg_score}`, 72, 975);
  ctx.fillStyle = C.ink;
  ctx.font = "16px 'Noto Sans SC', sans-serif";
  const best = data.yearly.best_years[0];
  const worst = data.yearly.worst_years[0];
  if (best) ctx.fillText(`最佳流年：${best.year} ${best.ganZhi}（${best.score}分）`, 72, 1010);
  if (worst) ctx.fillText(`低谷流年：${worst.year} ${worst.ganZhi}（${worst.score}分）`, 72, 1040);
  ctx.fillStyle = C.inkLight;
  ctx.font = "13px 'Noto Sans SC', sans-serif";
  ctx.fillText("评分为干支作用量化研究参考，非吉凶断言。", 72, 1072);

  // 页脚
  ctx.fillStyle = C.inkLight;
  ctx.font = "13px 'Noto Sans SC', sans-serif";
  const d = new Date();
  ctx.fillText(`观澜命理工作台 · ${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} 生成`, 40, H - 30);

  canvas.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `人生K线_${p?.name ?? "命盘"}.png`;
    a.click();
    URL.revokeObjectURL(a.href);
  }, "image/png");
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
