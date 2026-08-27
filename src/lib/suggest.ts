/**
 * 今日训练建议。
 *
 * 设计原则：
 *  - 永远给三个可选方案，用户可以选任何一个，不做强制
 *  - 每个建议都必须能解释「为什么」，理由来自用户自己填的状态评估
 *  - 经期本身不是禁止训练的理由。只有用户自己报告的不适程度才影响建议
 *  - 措辞是「你记录到的」，不是「研究表明你现在应该」
 */

import { computeCycleStatus, type CycleStatus } from "./cycle";
import { today } from "./date";
import { isLegSlot } from "./schedule";
import type {
  ISODate,
  PlannedSession,
  Profile,
  Readiness,
  PeriodLog,
} from "./types";
import { CARDIO_LABELS } from "./types";

export type PlanChoice = "as-planned" | "reduced" | "recover";

export interface SuggestionOption {
  key: PlanChoice;
  title: string;
  detail: string;
  /** 该方案下建议的强度描述 */
  intensity: string;
  recommended: boolean;
}

export interface DailySuggestion {
  /** 今天原定的安排 */
  planned: PlannedSession | null;
  plannedLabel: string;
  options: SuggestionOption[];
  /** 推荐哪一个 */
  recommended: PlanChoice;
  /** 推荐的理由，逐条列出，全部来自用户输入 */
  reasons: string[];
  /** 0–100，越高说明状态越好。仅在填过评估后有效 */
  score: number | null;
  cycle: CycleStatus;
}

/**
 * 把 5 项自评折算成 0–100 的状态分。
 * 酸痛和经期不适是反向项（分数越高状态越差）。
 */
export function readinessScore(r: Readiness): number {
  const positive = r.energy + r.sleep + r.motivation; // 3–15
  const negative = r.soreness + r.periodDiscomfort; // 2–10
  // 正向占 3/5 权重，反向占 2/5
  const pos = (positive - 3) / 12; // 0–1
  const neg = (negative - 2) / 8; // 0–1
  return Math.round(Math.max(0, Math.min(1, pos * 0.6 + (1 - neg) * 0.4)) * 100);
}

export function scoreBand(score: number): "good" | "ok" | "low" {
  if (score >= 68) return "good";
  if (score >= 42) return "ok";
  return "low";
}

export function buildSuggestion(
  args: {
    profile: Profile;
    periods: PeriodLog[];
    sessions: PlannedSession[];
    readiness: Readiness | null;
  },
  date: ISODate = today(),
): DailySuggestion {
  const { profile, periods, sessions, readiness } = args;
  const cycle = computeCycleStatus(periods, profile.cycle, date);

  const planned =
    sessions.find((s) => s.date === date && s.status !== "skipped") ?? null;

  const plannedLabel = describeSession(planned, profile);
  const reasons: string[] = [];

  const score = readiness ? readinessScore(readiness) : null;

  let recommended: PlanChoice = "as-planned";

  if (readiness) {
    const band = scoreBand(score!);

    if (readiness.energy <= 2) reasons.push(`你记录到精力偏低（${readiness.energy}/5）`);
    if (readiness.sleep <= 2) reasons.push(`睡眠质量偏差（${readiness.sleep}/5）`);
    if (readiness.soreness >= 4) reasons.push(`肌肉酸痛明显（${readiness.soreness}/5）`);
    if (readiness.periodDiscomfort >= 4) {
      reasons.push(`经期不适明显（${readiness.periodDiscomfort}/5）`);
    }
    if (readiness.motivation <= 2) reasons.push(`今天训练意愿不高（${readiness.motivation}/5）`);

    if (readiness.energy >= 4 && readiness.motivation >= 4) {
      reasons.push(`精力和训练意愿都不错（${readiness.energy}/5、${readiness.motivation}/5）`);
    }
    if (readiness.sleep >= 4) reasons.push(`昨晚睡得不错（${readiness.sleep}/5）`);

    if (band === "low") recommended = "recover";
    else if (band === "ok") recommended = "reduced";
    else recommended = "as-planned";

    // 单项极端值可以单独触发降级：即使总分不低，剧烈不适也不该硬练
    if (readiness.periodDiscomfort === 5 || readiness.soreness === 5) {
      recommended = recommended === "as-planned" ? "reduced" : "recover";
    }

    // 腿日 + 明显腿部酸痛 -> 至少降量
    if (
      planned?.kind === "strength" &&
      planned.slot &&
      isLegSlot(planned.slot, profile.split) &&
      readiness.soreness >= 4
    ) {
      if (recommended === "as-planned") recommended = "reduced";
      reasons.push(`今天原定${profile.split.slots[planned.slot]}，而酸痛还没消`);
    }
  } else {
    reasons.push("还没填今天的状态评估，先按原计划给建议");
  }

  // 经期状态只作为「参考信息」呈现，不直接决定建议
  if (cycle.inPeriod && (!readiness || readiness.periodDiscomfort <= 3)) {
    reasons.push("你正处于经期，但没有报告明显不适，是否训练由你决定");
  }

  const options = buildOptions(planned, profile, recommended);

  return {
    planned,
    plannedLabel,
    options,
    recommended,
    reasons,
    score,
    cycle,
  };
}

function buildOptions(
  planned: PlannedSession | null,
  profile: Profile,
  recommended: PlanChoice,
): SuggestionOption[] {
  const label = describeSession(planned, profile);

  const asPlanned: SuggestionOption = {
    key: "as-planned",
    title: "按计划训练",
    detail: planned ? `完成今天的${label}，正常组数和重量。` : "自由安排一次完整训练。",
    intensity: "常规强度",
    recommended: recommended === "as-planned",
  };

  const reduced: SuggestionOption = {
    key: "reduced",
    title: "降低强度或训练量",
    detail: planned?.kind === "cardio"
      ? "有氧时长砍掉三分之一，配速放慢，心率控制在轻松区间。"
      : "重量降 10–20%，或每个动作少做一组。动作模式不变，把这次当作维持。",
    intensity: "约七成强度",
    recommended: recommended === "reduced",
  };

  const recover: SuggestionOption = {
    key: "recover",
    title: "低强度有氧、拉伸或休息",
    detail: "散步 20–30 分钟、拉伸或彻底休息。这次计划会顺延到之后的可训练日。",
    intensity: "恢复日",
    recommended: recommended === "recover",
  };

  return [asPlanned, reduced, recover];
}

export function describeSession(
  s: PlannedSession | null,
  profile: Profile,
): string {
  if (!s) return "休息日";
  if (s.kind === "rest") return "休息日";
  if (s.kind === "cardio") {
    return s.cardioType ? CARDIO_LABELS[s.cardioType] : "有氧";
  }
  if (s.slot) return `${profile.split.slots[s.slot]}（${s.slot}）`;
  return "力量训练";
}

export function sessionShortLabel(
  s: PlannedSession,
  profile: Profile,
): string {
  if (s.kind === "strength" && s.slot) return profile.split.slots[s.slot];
  if (s.kind === "cardio" && s.cardioType) return CARDIO_LABELS[s.cardioType];
  return "休息";
}
