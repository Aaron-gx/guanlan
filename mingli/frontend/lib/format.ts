import type { BirthProfile } from "./api";

const pad2 = (n: number) => String(n).padStart(2, "0");

/** 出生信息 → 中文格式：公历 2007年6月10日 16时20分（闰月/真太阳时另行标记）。 */
export function formatBirth(b: BirthProfile): string {
  const cal = b.calendar_type === "lunar" ? "农历" : "公历";
  const leap = b.is_leap_month ? "闰" : "";
  return `${cal}${leap} ${b.year}年${b.month}月${b.day}日 ${pad2(b.hour)}时${pad2(b.minute)}分`;
}

/** ISO 时间串（2007-06-10T15:37…）→ 2007年6月10日 15时37分。 */
export function formatCnDateTime(iso: string): string {
  const [d, t = ""] = iso.replace("T", " ").split(" ");
  const [y, m, day] = d.split("-").map(Number);
  const [h = "0", mi = "0"] = t.split(":");
  return `${y}年${m}月${day}日 ${pad2(+h)}时${pad2(+mi)}分`;
}

/** ISO 日期（2026-08-22）→ 2026年8月22日。 */
export function formatCnDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${y}年${m}月${d}日`;
}
