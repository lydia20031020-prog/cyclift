/**
 * 智能排期。
 *
 * 约束（按优先级）：
 *  1. 只排在用户声明可训练的星期几
 *  2. 同一肌群不连续两天高强度 —— 力量训练之间至少隔 1 天
 *  3. 腿日与腿部主导的有氧（跑步/骑行/爬坡/跳绳）错开
 *  4. 已完成 / 已跳过的历史条目一律不动
 *  5. 漏练顺延轮次，不从头开始
 *
 * 重排只影响「今天及以后、且状态为 planned、且 source 为 auto」的条目，
 * 用户手动放的（source: 'manual'）永远保留。
 */

import {
  addDays,
  daysInMonth,
  monthEnd,
  monthStart,
  today,
  weekday,
  weekEnd,
  weekStart,
} from "./date";
import type {
  CardioType,
  ISODate,
  PlannedSession,
  Profile,
  SplitPlan,
  SplitSlot,
} from "./types";
import { LEG_DOMINANT_CARDIO } from "./types";

const SLOTS: SplitSlot[] = ["A", "B", "C"];

export function nextSlotAfter(slot: SplitSlot): SplitSlot {
  return SLOTS[(SLOTS.indexOf(slot) + 1) % 3];
}

export function isLegSlot(slot: SplitSlot, split: SplitPlan): boolean {
  const muscles = split.muscles[slot] ?? [];
  return muscles.some((m) =>
    ["股四头", "臀", "腘绳", "小腿", "下肢", "全身"].includes(m),
  );
}

function uid(prefix: string, n: number): string {
  return `${prefix}-${n}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * 推进轮次：根据已完成的力量训练历史，算出下一次该练哪个槽位。
 * 漏练不会重置——只看「实际完成的最后一个槽位」往后推。
 *
 * before 当天完成的也算进来：补记今天的训练后，后面的轮次要跟着走。
 */
export function resolveNextSlot(
  sessions: PlannedSession[],
  profile: Profile,
  before: ISODate = today(),
): SplitSlot {
  const doneStrength = sessions
    .filter(
      (s) => s.kind === "strength" && s.status === "done" && s.date <= before,
    )
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const last = doneStrength[doneStrength.length - 1];
  if (last?.slot) return nextSlotAfter(last.slot);
  return profile.nextSlot;
}

export interface ScheduleOptions {
  from: ISODate;
  to: ISODate;
  /** 每周训练目标；用于决定力量 : 有氧的配比 */
  profile: Profile;
  existing: PlannedSession[];
}

export interface ScheduleResult {
  sessions: PlannedSession[];
  /** 被这次重排新生成的条目数 */
  added: number;
  /** 被移除的旧的自动条目数 */
  removed: number;
}

/**
 * 生成 / 重排 [from, to] 区间内的训练安排。
 *
 * 保留：from 之前的一切、已完成/已跳过的、手动添加的。
 * 重排：from 及以后、planned 且 source==='auto' 的。
 *
 * 分两趟走：先把力量训练全部定下来，再往剩下的空位填有氧。
 * 单趟贪心做不到「避开腿日」——决定某天的有氧时，第二天的腿日还没生成。
 */
export function buildSchedule(opts: ScheduleOptions): ScheduleResult {
  const { from, to, profile, existing } = opts;
  const split = profile.split;

  const kept = existing.filter(
    (s) => s.date < from || s.status !== "planned" || s.source === "manual",
  );
  const removed = existing.length - kept.length;

  // 已占用的日期（手动条目 / 已完成记录）不再自动排
  const occupied = new Set(kept.filter((s) => s.date >= from).map((s) => s.date));

  const availableDays: ISODate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (!profile.availableWeekdays.includes(weekday(d))) continue;
    if (occupied.has(d)) continue;
    availableDays.push(d);
  }

  // 力量 : 有氧的配比按每周目标折算
  const totalGoal =
    profile.weeklyStrengthGoal + profile.weeklyCardioGoal || 1;
  const strengthShare = profile.weeklyStrengthGoal / totalGoal;
  const strengthQuota = Math.round(availableDays.length * strengthShare);

  // 已存在的力量日，参与间隔约束
  const strengthByDate = new Map<ISODate, SplitSlot>();
  for (const s of kept) {
    if (s.kind === "strength" && s.slot) strengthByDate.set(s.date, s.slot);
  }

  /* --------------------------- 第一趟：安排力量 --------------------------- */

  let slot = resolveNextSlot(existing, profile, from);
  const generated: PlannedSession[] = [];
  const usedDays = new Set<ISODate>();

  for (let i = 0; i < availableDays.length && generated.length < strengthQuota; i++) {
    const date = availableDays[i];
    // 前后都不能紧挨另一个力量日
    if (strengthByDate.has(addDays(date, -1))) continue;
    if (strengthByDate.has(addDays(date, 1))) continue;

    generated.push({
      id: uid("s", i),
      date,
      kind: "strength",
      slot,
      status: "planned",
      source: "auto",
    });
    strengthByDate.set(date, slot);
    usedDays.add(date);
    slot = nextSlotAfter(slot);
  }

  /* --------------------------- 第二趟：填入有氧 --------------------------- */

  const preferredCardio: CardioType[] = profile.cardioTypes.length
    ? profile.cardioTypes
    : ["run"];
  const nonLegCardio = preferredCardio.filter(
    (c) => !LEG_DOMINANT_CARDIO.includes(c),
  );

  let rotation = 0;
  for (let i = 0; i < availableDays.length; i++) {
    const date = availableDays[i];
    if (usedDays.has(date)) continue;

    // 此时所有腿日都已确定，前后一天的判断才是可靠的
    const nearLegDay = [-1, 0, 1].some((off) => {
      const s = strengthByDate.get(addDays(date, off));
      return s !== undefined && isLegSlot(s, split);
    });

    const pool =
      nearLegDay && nonLegCardio.length ? nonLegCardio : preferredCardio;
    const cardioType = pool[rotation % pool.length];
    rotation++;

    generated.push({
      id: uid("c", i),
      date,
      kind: "cardio",
      cardioType,
      status: "planned",
      source: "auto",
    });
  }

  const sessions = [...kept, ...generated].sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : 0,
  );

  return { sessions, added: generated.length, removed };
}

/**
 * 重新推导未来力量训练的轮次。
 *
 * 临时加练或补记一次力量训练后，后面已排好的槽位就对不上了
 * ——会出现「今天练推，明天还是推」。这里按完成历史重新往后推，
 * 只改 slot，不动日期，用户排好的日子不受影响。
 */
export function resyncSlots(
  sessions: PlannedSession[],
  profile: Profile,
  from: ISODate = today(),
): PlannedSession[] {
  let slot = resolveNextSlot(sessions, profile, from);

  return sessions.map((s) => {
    if (s.kind !== "strength" || s.status !== "planned" || s.date < from) {
      return s;
    }
    const next = { ...s, slot };
    slot = nextSlotAfter(slot);
    return next;
  });
}

/**
 * 漏练顺延：把某一天的计划推到之后最近的一个可训练日，
 * 后续同类条目依次后移，不改变轮次顺序。
 */
export function deferSession(
  sessions: PlannedSession[],
  sessionId: string,
  profile: Profile,
): PlannedSession[] {
  const target = sessions.find((s) => s.id === sessionId);
  if (!target) return sessions;

  const busy = new Set(
    sessions.filter((s) => s.id !== sessionId).map((s) => s.date),
  );

  let candidate = addDays(target.date, 1);
  let guard = 0;
  while (guard++ < 60) {
    if (profile.availableWeekdays.includes(weekday(candidate)) && !busy.has(candidate)) {
      break;
    }
    candidate = addDays(candidate, 1);
  }

  return sessions
    .map((s) => (s.id === sessionId ? { ...s, date: candidate } : s))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/* --------------------------------- 月度进度 -------------------------------- */

export interface GoalProgress {
  strengthDone: number;
  strengthPlanned: number;
  strengthGoal: number;
  cardioDone: number;
  cardioPlanned: number;
  cardioGoal: number;
  /** 若剩余计划全部完成，预计总数 */
  strengthProjected: number;
  cardioProjected: number;
  /** 还差几次达成目标（已考虑剩余计划） */
  strengthGap: number;
  cardioGap: number;
  /** 当前统计区间还剩几个可训练日 */
  remainingSlots: number;
  /** A/B/C 三类的完成分布 */
  slotBalance: Record<SplitSlot, number>;
}

export function monthProgress(
  sessions: PlannedSession[],
  profile: Profile,
  anchor: ISODate = today(),
): GoalProgress {
  const from = monthStart(anchor);
  const to = monthEnd(anchor);
  const weeks = daysInMonth(anchor) / 7;
  return periodProgress(
    sessions,
    profile,
    from,
    to,
    Math.round(profile.weeklyStrengthGoal * weeks),
    Math.round(profile.weeklyCardioGoal * weeks),
  );
}

/** 首页使用自然周目标，不把用户填写的周频次换算成月度数字。 */
export function weekProgress(
  sessions: PlannedSession[],
  profile: Profile,
  anchor: ISODate = today(),
): GoalProgress {
  return periodProgress(
    sessions,
    profile,
    weekStart(anchor),
    weekEnd(anchor),
    profile.weeklyStrengthGoal,
    profile.weeklyCardioGoal,
  );
}

function periodProgress(
  sessions: PlannedSession[],
  profile: Profile,
  from: ISODate,
  to: ISODate,
  strengthGoal: number,
  cardioGoal: number,
): GoalProgress {
  const inRange = sessions.filter((s) => s.date >= from && s.date <= to);
  const now = today();

  const strengthDone = inRange.filter(
    (s) => s.kind === "strength" && s.status === "done",
  ).length;
  const strengthPlanned = inRange.filter(
    (s) => s.kind === "strength" && s.status === "planned" && s.date >= now,
  ).length;
  const cardioDone = inRange.filter(
    (s) => s.kind === "cardio" && s.status === "done",
  ).length;
  const cardioPlanned = inRange.filter(
    (s) => s.kind === "cardio" && s.status === "planned" && s.date >= now,
  ).length;

  const slotBalance: Record<SplitSlot, number> = { A: 0, B: 0, C: 0 };
  for (const s of inRange) {
    if (s.kind === "strength" && s.status === "done" && s.slot) {
      slotBalance[s.slot]++;
    }
  }

  let remainingSlots = 0;
  for (let d = now > from ? now : from; d <= to; d = addDays(d, 1)) {
    if (profile.availableWeekdays.includes(weekday(d))) remainingSlots++;
  }

  const strengthProjected = strengthDone + strengthPlanned;
  const cardioProjected = cardioDone + cardioPlanned;

  return {
    strengthDone,
    strengthPlanned,
    strengthGoal,
    cardioDone,
    cardioPlanned,
    cardioGoal,
    strengthProjected,
    cardioProjected,
    strengthGap: Math.max(0, strengthGoal - strengthProjected),
    cardioGap: Math.max(0, cardioGoal - cardioProjected),
    remainingSlots,
    slotBalance,
  };
}

/** 找出可能有冲突的日期（连续力量、腿日撞高强度跑）。 */
export function findConflicts(
  sessions: PlannedSession[],
  split: SplitPlan,
): { date: ISODate; reason: string }[] {
  const out: { date: ISODate; reason: string }[] = [];
  const byDate = new Map<ISODate, PlannedSession[]>();
  for (const s of sessions) {
    if (s.status === "skipped") continue;
    const arr = byDate.get(s.date) ?? [];
    arr.push(s);
    byDate.set(s.date, arr);
  }

  for (const [date, items] of byDate) {
    const strength = items.find((i) => i.kind === "strength");
    if (!strength?.slot) continue;

    const prev = byDate.get(addDays(date, -1)) ?? [];
    const prevStrength = prev.find((i) => i.kind === "strength");
    if (prevStrength?.slot === strength.slot) {
      out.push({
        date,
        reason: `与昨天同为${split.slots[strength.slot]}，同一肌群连续两天`,
      });
      continue;
    }

    if (isLegSlot(strength.slot, split)) {
      const cardio = items.find(
        (i) =>
          i.kind === "cardio" &&
          i.cardioType &&
          LEG_DOMINANT_CARDIO.includes(i.cardioType),
      );
      if (cardio) {
        out.push({ date, reason: "腿日叠加了腿部主导的有氧" });
      }
    }
  }

  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}
