/**
 * 日期工具。
 *
 * 全部基于本地时区的 'YYYY-MM-DD' 字符串。刻意不用 `new Date(str)`
 * 解析裸日期串 —— 那会被当成 UTC 午夜，在东八区读回来就变成前一天。
 */

import type { ISODate } from "./types";

export function toISO(d: Date): ISODate {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** 把 'YYYY-MM-DD' 解析成本地时区的当天零点。 */
export function fromISO(s: ISODate): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function today(): ISODate {
  return toISO(new Date());
}

export function addDays(s: ISODate, n: number): ISODate {
  const d = fromISO(s);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

export function addMonths(s: ISODate, n: number): ISODate {
  const d = fromISO(s);
  const targetMonth = d.getMonth() + n;
  d.setDate(1);
  d.setMonth(targetMonth);
  return toISO(d);
}

/** a - b，单位天。同为本地零点，除法安全。 */
export function diffDays(a: ISODate, b: ISODate): number {
  const ms = fromISO(a).getTime() - fromISO(b).getTime();
  return Math.round(ms / 86400000);
}

export function isBefore(a: ISODate, b: ISODate): boolean {
  return a < b;
}

export function isAfter(a: ISODate, b: ISODate): boolean {
  return a > b;
}

export function isSameOrAfter(a: ISODate, b: ISODate): boolean {
  return a >= b;
}

export function clampDate(s: ISODate, min: ISODate, max: ISODate): ISODate {
  if (s < min) return min;
  if (s > max) return max;
  return s;
}

/** 0=周日 … 6=周六 */
export function weekday(s: ISODate): number {
  return fromISO(s).getDay();
}

export const WEEKDAY_LABELS = ["日", "一", "二", "三", "四", "五", "六"];

export function weekdayLabel(s: ISODate): string {
  return WEEKDAY_LABELS[weekday(s)];
}

export function monthKey(s: ISODate): string {
  return s.slice(0, 7);
}

export function monthStart(s: ISODate): ISODate {
  return `${s.slice(0, 7)}-01`;
}

export function monthEnd(s: ISODate): ISODate {
  const d = fromISO(s);
  return toISO(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}

export function daysInMonth(s: ISODate): number {
  const d = fromISO(s);
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
}

/** 本周的周一。用周一作为周起点，符合国内习惯。 */
export function weekStart(s: ISODate): ISODate {
  const wd = weekday(s);
  const back = wd === 0 ? 6 : wd - 1;
  return addDays(s, -back);
}

export function weekEnd(s: ISODate): ISODate {
  return addDays(weekStart(s), 6);
}

export function rangeDays(from: ISODate, to: ISODate): ISODate[] {
  const out: ISODate[] = [];
  let cur = from;
  let guard = 0;
  while (cur <= to && guard++ < 1000) {
    out.push(cur);
    cur = addDays(cur, 1);
  }
  return out;
}

/** 日历网格：整月 + 前后补齐成整周（周一起）。 */
export function calendarGrid(anchor: ISODate): ISODate[] {
  const first = monthStart(anchor);
  const last = monthEnd(anchor);
  return rangeDays(weekStart(first), weekEnd(last));
}

export function formatCN(s: ISODate): string {
  const d = fromISO(s);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

export function formatCNFull(s: ISODate): string {
  const d = fromISO(s);
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

export function formatMonthCN(s: ISODate): string {
  const d = fromISO(s);
  return `${d.getFullYear()}年${d.getMonth() + 1}月`;
}

/** 「今天 / 明天 / 3天后 / 5天前」 */
export function relativeCN(target: ISODate, base: ISODate = today()): string {
  const n = diffDays(target, base);
  if (n === 0) return "今天";
  if (n === 1) return "明天";
  if (n === 2) return "后天";
  if (n === -1) return "昨天";
  if (n > 0) return `${n} 天后`;
  return `${-n} 天前`;
}

/** 秒/公里 -> "5'30\"" */
export function formatPace(secPerKm?: number): string {
  if (!secPerKm || !Number.isFinite(secPerKm)) return "—";
  const m = Math.floor(secPerKm / 60);
  const s = Math.round(secPerKm % 60);
  return `${m}'${String(s).padStart(2, "0")}"`;
}

export function formatDuration(min?: number): string {
  if (!min) return "—";
  if (min < 60) return `${min} 分钟`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} 小时 ${m} 分` : `${h} 小时`;
}
