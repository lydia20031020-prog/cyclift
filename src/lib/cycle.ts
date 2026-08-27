/**
 * 生理周期预测。
 *
 * 用用户记录的历史周期长度做预测，历史不足时退回到设置里的平均值。
 * 刻意保守：只给区间和置信度，不宣称任何「某阶段一定更强/更弱」。
 */

import { addDays, diffDays, today } from "./date";
import type { CycleSettings, ISODate, PeriodLog, PhaseKey } from "./types";

export interface CycleStatus {
  /** 是否有足够信息给出判断 */
  known: boolean;
  /** 当前周期第几天，从 1 开始 */
  dayOfCycle: number;
  phase: PhaseKey;
  /** 是否正处于（记录的或预测的）经期 */
  inPeriod: boolean;
  /** 预测的下次经期开始日 */
  nextPeriodStart: ISODate;
  /** 预测区间（不规律时更宽） */
  nextPeriodRange: [ISODate, ISODate];
  daysUntilNextPeriod: number;
  /** 预测所用的周期长度 */
  cycleLength: number;
  periodLength: number;
  /** 'high' 需要 ≥3 段历史且波动小 */
  confidence: "high" | "medium" | "low";
  /** 用于 UI 展示预测依据 */
  basis: string;
}

/** 取最近的一次月经开始日：优先用记录，其次用设置里的值。 */
export function latestPeriodStart(
  periods: PeriodLog[],
  cycle: CycleSettings,
): ISODate {
  const sorted = [...periods].sort((a, b) => (a.start < b.start ? 1 : -1));
  const now = today();
  // 忽略未来日期的误录
  const valid = sorted.find((p) => p.start <= now);
  if (valid) return valid.start;
  return cycle.lastPeriodStart;
}

/** 从历史记录里算出相邻两次经期的间隔。 */
export function observedCycleLengths(periods: PeriodLog[]): number[] {
  const sorted = [...periods]
    .map((p) => p.start)
    .sort()
    .filter((s, i, arr) => arr.indexOf(s) === i);
  const out: number[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const gap = diffDays(sorted[i], sorted[i - 1]);
    // 过滤明显的误录：正常周期在 15–60 天之间
    if (gap >= 15 && gap <= 60) out.push(gap);
  }
  return out;
}

export function observedPeriodLengths(periods: PeriodLog[]): number[] {
  return periods
    .filter((p) => p.end)
    .map((p) => diffDays(p.end!, p.start) + 1)
    .filter((n) => n >= 1 && n <= 14);
}

function mean(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

function stdev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
}

export function computeCycleStatus(
  periods: PeriodLog[],
  cycle: CycleSettings,
  onDate: ISODate = today(),
): CycleStatus {
  const observed = observedCycleLengths(periods);
  // 只取最近 6 段，太久远的参考价值低
  const recent = observed.slice(-6);
  const observedPeriods = observedPeriodLengths(periods).slice(-6);

  let cycleLength = cycle.avgCycleLength;
  let basis = `你设置的平均周期 ${cycle.avgCycleLength} 天`;
  let confidence: CycleStatus["confidence"] = cycle.regular ? "medium" : "low";

  if (recent.length >= 2) {
    cycleLength = Math.round(mean(recent));
    const sd = stdev(recent);
    basis = `最近 ${recent.length} 次记录的平均间隔 ${cycleLength} 天`;
    if (recent.length >= 3 && sd <= 2.5 && cycle.regular) confidence = "high";
    else if (sd <= 5) confidence = "medium";
    else confidence = "low";
  }

  const periodLength =
    observedPeriods.length >= 2
      ? Math.round(mean(observedPeriods))
      : cycle.periodLength;

  const anchor = latestPeriodStart(periods, cycle);

  // 若锚点已经过去了不止一个周期（用户漏记），向前推进到最近的一个预测起点
  let start = anchor;
  let guard = 0;
  while (diffDays(onDate, start) >= cycleLength && guard++ < 60) {
    start = addDays(start, cycleLength);
  }

  const dayOfCycle = diffDays(onDate, start) + 1;
  const nextPeriodStart = addDays(start, cycleLength);
  const daysUntilNextPeriod = diffDays(nextPeriodStart, onDate);

  // 不规律时把区间放宽
  const slack = confidence === "high" ? 1 : confidence === "medium" ? 2 : 4;
  const nextPeriodRange: [ISODate, ISODate] = [
    addDays(nextPeriodStart, -slack),
    addDays(nextPeriodStart, slack),
  ];

  const inLoggedPeriod = periods.some((p) => {
    const end = p.end ?? addDays(p.start, periodLength - 1);
    return onDate >= p.start && onDate <= end;
  });
  const inPredictedPeriod = dayOfCycle >= 1 && dayOfCycle <= periodLength;
  const inPeriod = inLoggedPeriod || inPredictedPeriod;

  return {
    known: true,
    dayOfCycle,
    phase: phaseForDay(dayOfCycle, cycleLength, periodLength),
    inPeriod,
    nextPeriodStart,
    nextPeriodRange,
    daysUntilNextPeriod,
    cycleLength,
    periodLength,
    confidence,
    basis,
  };
}

/**
 * 阶段划分。黄体期长度相对固定（约 14 天），所以从周期末尾倒推排卵，
 * 比按比例切分更贴近实际。
 */
export function phaseForDay(
  day: number,
  cycleLength: number,
  periodLength: number,
): PhaseKey {
  if (day <= periodLength) return "menstrual";
  const ovulationDay = cycleLength - 14;
  if (day >= ovulationDay - 2 && day <= ovulationDay + 2) return "ovulation";
  if (day < ovulationDay) return "follicular";
  return "luteal";
}

/** 某一天的阶段（用于日历着色）。 */
export function phaseOn(
  date: ISODate,
  periods: PeriodLog[],
  cycle: CycleSettings,
): { phase: PhaseKey; predicted: boolean; dayOfCycle: number } {
  const logged = periods.find((p) => {
    const end = p.end ?? addDays(p.start, cycle.periodLength - 1);
    return date >= p.start && date <= end;
  });
  const status = computeCycleStatus(periods, cycle, date);
  if (logged) {
    return {
      phase: "menstrual",
      predicted: false,
      dayOfCycle: diffDays(date, logged.start) + 1,
    };
  }
  return {
    phase: status.phase,
    predicted: true,
    dayOfCycle: status.dayOfCycle,
  };
}

/** 未来 N 个月的预测经期区间，用于日历叠加。 */
export function predictedPeriods(
  periods: PeriodLog[],
  cycle: CycleSettings,
  from: ISODate,
  to: ISODate,
): { start: ISODate; end: ISODate }[] {
  const status = computeCycleStatus(periods, cycle, from);
  const out: { start: ISODate; end: ISODate }[] = [];
  // 从锚点往前回溯几个周期，保证覆盖 from 之前开始、from 之后结束的那一段
  let cur = addDays(status.nextPeriodStart, -status.cycleLength * 3);
  let guard = 0;
  while (cur <= to && guard++ < 60) {
    const end = addDays(cur, status.periodLength - 1);
    if (end >= from) {
      // 已有真实记录的区间不再重复预测
      const overlapsLogged = periods.some((p) => {
        const pEnd = p.end ?? addDays(p.start, status.periodLength - 1);
        return !(pEnd < cur || p.start > end);
      });
      if (!overlapsLogged) out.push({ start: cur, end });
    }
    cur = addDays(cur, status.cycleLength);
  }
  return out;
}

/** 阶段的一句话描述。措辞保持中性，说的是「常见体验」而非「你一定会」。 */
export const PHASE_NOTES: Record<PhaseKey, string> = {
  menstrual:
    "很多人这几天体感偏低，也有人完全不受影响。以你今天的实际感受为准。",
  follicular: "不少人这段时间恢复较快，适合安排相对有挑战的训练。",
  ovulation: "体感通常较好。关节稳定性因人而异，大重量时注意动作控制。",
  luteal: "有人会觉得心率偏高、体温上升、更容易累。按体感调整强度即可。",
};

export function periodDayLabel(status: CycleStatus): string {
  if (status.inPeriod) return `经期第 ${status.dayOfCycle} 天`;
  return `周期第 ${status.dayOfCycle} 天`;
}
