/** 五行工具：干支 → 五行 → 样式类。 */

export const WX_OF_GAN: Record<string, string> = {
  甲: "木", 乙: "木", 丙: "火", 丁: "火", 戊: "土",
  己: "土", 庚: "金", 辛: "金", 壬: "水", 癸: "水",
};

export const WX_OF_ZHI: Record<string, string> = {
  寅: "木", 卯: "木", 巳: "火", 午: "火", 申: "金", 酉: "金",
  亥: "水", 子: "水", 辰: "土", 戌: "土", 丑: "土", 未: "土",
};

export const WX_CLASS: Record<string, string> = {
  金: "wx-jin",
  木: "wx-mu",
  水: "wx-shui",
  火: "wx-huo",
  土: "wx-tu",
};

/** 五行 → 设计 token 颜色（v4：力度条/干支边框用）。 */
export const WX_COLOR: Record<string, string> = {
  金: "var(--wx-metal)",
  木: "var(--wx-wood)",
  水: "var(--wx-water)",
  火: "var(--wx-fire)",
  土: "var(--wx-earth)",
};

export const WX_DOT: Record<string, string> = {
  金: "dot-jin",
  木: "dot-mu",
  水: "dot-shui",
  火: "dot-huo",
  土: "dot-tu",
};

/** 五行 → demo class 前缀（el-gold / el-wood / …）。 */
export function wxEl(wx: string): string {
  return wx === "金" ? "gold" : wx === "木" ? "wood" : wx === "水" ? "water" : wx === "火" ? "fire" : "earth";
}

/** 五行 → demo CSS 变量名（--gold / --wood / …）。 */
export function wxVar(wx: string): string {
  return `var(--${wxEl(wx)})`;
}

/** 五行 → 原始色值（深色区光晕/标记点等需要拼 rgba 的场景）。 */
export const WX_HEX: Record<string, string> = {
  金: "#b8891e",
  木: "#3e7a4f",
  水: "#2f6d9e",
  火: "#c0392b",
  土: "#9a6a3a",
};

/** 五行 → 深底可读浅色（墨绿主视觉区上的五行文字用）。 */
export const WX_TINT: Record<string, string> = {
  金: "#e8d5a8",
  木: "#b9d8c2",
  水: "#b0cbe0",
  火: "#eec2bb",
  土: "#ddc3a8",
};

/** 五行 → 浅底色（头部视觉区/色块背景，对应 token --gold-bg 等）。 */
export const WX_BG: Record<string, string> = {
  金: "#faf3e2",
  木: "#e9f2ec",
  水: "#e8f1f7",
  火: "#fbeae8",
  土: "#f3ece2",
};

export function ganWx(gan: string): string {
  return WX_OF_GAN[gan] ?? "土";
}

export function zhiWx(zhi: string): string {
  return WX_OF_ZHI[zhi] ?? "土";
}
