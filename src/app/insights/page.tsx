"use client";

import { useMemo, useState } from "react";
import {
  Card,
  CardHeader,
  Chip,
  cn,
  Divider,
  EmptyState,
  Pill,
  ProgressBar,
  Stat,
} from "@/components/ui";
import { useStore } from "@/lib/store";
import {
  addMonths,
  formatCN,
  formatPace,
  monthStart,
  today,
} from "@/lib/date";
import { phaseOn } from "@/lib/cycle";
import { monthProgress } from "@/lib/schedule";
import {
  CARDIO_LABELS,
  FEEL_TAG_LABELS,
  PHASE_LABELS,
  type CardioLog,
  type FeelTag,
  type PhaseKey,
  type SplitSlot,
  type StrengthLog,
} from "@/lib/types";

export default function InsightsPage() {
  const { data } = useStore();
  const profile = data.profile!;
  const now = today();

  const [range, setRange] = useState<"month" | "quarter" | "all">("month");

  const from = useMemo(() => {
    if (range === "all") return "0000-01-01";
    if (range === "quarter") return monthStart(addMonths(now, -2));
    return monthStart(now);
  }, [range, now]);

  const logs = useMemo(
    () => data.logs.filter((l) => l.date >= from),
    [data.logs, from],
  );

  const strengthLogs = useMemo(
    () => logs.filter((l): l is StrengthLog => l.type === "strength"),
    [logs],
  );
  const cardioLogs = useMemo(
    () => logs.filter((l): l is CardioLog => l.type === "cardio"),
    [logs],
  );

  const progress = useMemo(
    () => monthProgress(data.sessions, profile, now),
    [data.sessions, profile, now],
  );

  /* ------------------------------ A/B/C 均衡度 ------------------------------ */
  const slotCounts = useMemo(() => {
    const c: Record<SplitSlot, number> = { A: 0, B: 0, C: 0 };
    for (const l of strengthLogs) c[l.slot]++;
    return c;
  }, [strengthLogs]);

  const slotTotal = slotCounts.A + slotCounts.B + slotCounts.C;
  const slotSpread = slotTotal
    ? Math.max(slotCounts.A, slotCounts.B, slotCounts.C) -
      Math.min(slotCounts.A, slotCounts.B, slotCounts.C)
    : 0;

  /* ------------------------------- 动作容量趋势 ------------------------------ */
  const exerciseTrends = useMemo(() => {
    const byName = new Map<
      string,
      { date: string; topWeight: number; volume: number }[]
    >();
    for (const l of [...strengthLogs].sort((a, b) => (a.date < b.date ? -1 : 1))) {
      for (const ex of l.exercises) {
        const name = ex.name.trim();
        if (!name) continue;
        const topWeight = ex.sets.reduce((m, s) => Math.max(m, s.weight ?? 0), 0);
        const volume = ex.sets.reduce(
          (s, set) => s + (set.weight ?? 0) * (set.reps ?? 0),
          0,
        );
        if (!topWeight && !volume) continue;
        const arr = byName.get(name) ?? [];
        arr.push({ date: l.date, topWeight, volume });
        byName.set(name, arr);
      }
    }
    // 只展示有 2 次以上记录的动作，单点看不出趋势
    return [...byName.entries()]
      .filter(([, pts]) => pts.length >= 2)
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 5);
  }, [strengthLogs]);

  /* -------------------------------- 有氧趋势 -------------------------------- */
  const cardioTrend = useMemo(() => {
    const sorted = [...cardioLogs].sort((a, b) => (a.date < b.date ? -1 : 1));
    return sorted.map((c) => ({
      date: c.date,
      duration: c.durationMin,
      distance: c.distanceKm ?? 0,
      pace: c.paceSecPerKm ?? 0,
      hr: c.avgHr ?? 0,
      type: c.cardioType,
    }));
  }, [cardioLogs]);

  const cardioTotals = useMemo(() => {
    const min = cardioLogs.reduce((s, c) => s + (c.durationMin || 0), 0);
    const km = cardioLogs.reduce((s, c) => s + (c.distanceKm || 0), 0);
    const withHr = cardioLogs.filter((c) => c.avgHr);
    const avgHr = withHr.length
      ? Math.round(withHr.reduce((s, c) => s + c.avgHr!, 0) / withHr.length)
      : null;
    return { min, km: Math.round(km * 10) / 10, avgHr, count: cardioLogs.length };
  }, [cardioLogs]);

  /* ---------------------------- 周期阶段 × 体感分布 --------------------------- */
  const phaseFeel = useMemo(() => {
    if (!profile.cycle.trackCycle) return null;
    const buckets: Record<PhaseKey, { count: number; tags: Record<string, number> }> =
      {
        menstrual: { count: 0, tags: {} },
        follicular: { count: 0, tags: {} },
        ovulation: { count: 0, tags: {} },
        luteal: { count: 0, tags: {} },
      };
    for (const l of logs) {
      const p = phaseOn(l.date, data.periods, profile.cycle);
      const b = buckets[p.phase];
      b.count++;
      for (const t of l.feelTags) b.tags[t] = (b.tags[t] ?? 0) + 1;
    }
    return buckets;
  }, [logs, data.periods, profile.cycle]);

  /* -------------------------------- 中断原因 -------------------------------- */
  const skipAnalysis = useMemo(() => {
    const skipped = data.sessions.filter(
      (s) => s.status === "skipped" && s.date >= from,
    );
    // 用跳过当天的自评，反推最常见的中断诱因
    const reasons: Record<string, number> = {};
    for (const s of skipped) {
      const r = data.readiness.find((x) => x.date === s.date);
      if (!r) {
        reasons["没有记录状态"] = (reasons["没有记录状态"] ?? 0) + 1;
        continue;
      }
      const factors: [string, number][] = [
        ["精力低", 6 - r.energy],
        ["睡眠差", 6 - r.sleep],
        ["肌肉酸痛", r.soreness],
        ["经期不适", r.periodDiscomfort],
        ["训练意愿低", 6 - r.motivation],
      ];
      factors.sort((a, b) => b[1] - a[1]);
      const top = factors[0];
      if (top[1] >= 3) reasons[top[0]] = (reasons[top[0]] ?? 0) + 1;
      else reasons["其他"] = (reasons["其他"] ?? 0) + 1;
    }
    return {
      total: skipped.length,
      reasons: Object.entries(reasons).sort((a, b) => b[1] - a[1]),
    };
  }, [data.sessions, data.readiness, from]);

  /* -------------------------------- 复盘备忘 -------------------------------- */
  const notes = useMemo(
    () =>
      [...data.logs]
        .filter((l) => l.note?.trim())
        .sort((a, b) => (a.date < b.date ? 1 : -1))
        .slice(0, 8),
    [data.logs],
  );

  const hasData = data.logs.length > 0;

  return (
    <div className="mx-auto w-full max-w-[620px] px-4 pt-5 md:max-w-none md:px-0 md:pt-0">
      <div className="mb-4">
        <h1 className="text-[19px] font-semibold tracking-tight">数据洞察</h1>
        <p className="mt-0.5 text-[12.5px] leading-relaxed text-fg-subtle">
          这里都是你自己记录到的个人趋势，不是普适结论。
        </p>
      </div>

      <div className="mb-3 flex gap-2">
        <Chip active={range === "month"} onClick={() => setRange("month")}>
          本月
        </Chip>
        <Chip active={range === "quarter"} onClick={() => setRange("quarter")}>
          近三个月
        </Chip>
        <Chip active={range === "all"} onClick={() => setRange("all")}>
          全部
        </Chip>
      </div>

      {!hasData ? (
        <Card>
          <EmptyState
            title="还没有足够的数据"
            hint="记录几次训练之后，这里会显示你的完成率、重量趋势和体感分布。"
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {/* 完成率 */}
          <Card>
            <CardHeader
              title="本月完成率"
              subtitle="按每周目标折算；浅色部分是已排但未完成的计划"
            />
            <div className="space-y-4 px-4 pb-4">
              <div>
                <div className="mb-1.5 flex items-baseline justify-between text-[13px]">
                  <span className="font-medium">力量训练</span>
                  <span className="tnum text-fg-muted">
                    {progress.strengthDone} / {progress.strengthGoal} ·{" "}
                    {pct(progress.strengthDone, progress.strengthGoal)}%
                  </span>
                </div>
                <ProgressBar
                  value={progress.strengthDone}
                  max={progress.strengthGoal}
                  projected={progress.strengthProjected}
                  tone="brand"
                />
              </div>
              <div>
                <div className="mb-1.5 flex items-baseline justify-between text-[13px]">
                  <span className="font-medium">有氧训练</span>
                  <span className="tnum text-fg-muted">
                    {progress.cardioDone} / {progress.cardioGoal} ·{" "}
                    {pct(progress.cardioDone, progress.cardioGoal)}%
                  </span>
                </div>
                <ProgressBar
                  value={progress.cardioDone}
                  max={progress.cardioGoal}
                  projected={progress.cardioProjected}
                  tone="cardio"
                />
              </div>
            </div>
          </Card>

          {/* A/B/C 均衡 */}
          <Card>
            <CardHeader
              title="A / B / C 是否均衡"
              subtitle={
                slotTotal === 0
                  ? "还没有力量训练记录"
                  : slotSpread <= 1
                    ? "三类训练分布均匀"
                    : `最多和最少相差 ${slotSpread} 次，可以补一下少的那组`
              }
            />
            <div className="px-4 pb-4">
              <div className="flex items-end gap-3">
                {(["A", "B", "C"] as SplitSlot[]).map((slot) => {
                  const max = Math.max(1, ...Object.values(slotCounts));
                  // 柱子高度用 px 而不是百分比：父容器是 auto 高度，
                  // 百分比会解析成 0，柱子直接不显示。
                  const h = Math.round((slotCounts[slot] / max) * 80);
                  return (
                    <div key={slot} className="flex flex-1 flex-col items-center gap-1.5">
                      <span className="tnum text-[12px] font-semibold">
                        {slotCounts[slot]}
                      </span>
                      <div
                        className="w-full rounded-t-[6px] bg-brand transition-[height] duration-500"
                        style={{ height: `${Math.max(h, 3)}px` }}
                      />
                      <span className="text-[11.5px] text-fg-muted">
                        {profile.split.slots[slot]}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </Card>

          {/* 动作趋势 */}
          {exerciseTrends.length ? (
            <Card>
              <CardHeader title="动作重量趋势" subtitle="每个动作当次的最大重量" />
              <div className="space-y-4 px-4 pb-4">
                {exerciseTrends.map(([name, pts]) => (
                  <ExerciseSpark key={name} name={name} points={pts} />
                ))}
              </div>
            </Card>
          ) : null}

          {/* 有氧趋势 */}
          {cardioTrend.length ? (
            <Card>
              <CardHeader title="有氧趋势" />
              <div className="px-4 pb-4">
                <div className="mb-4 grid grid-cols-4 gap-3">
                  <Stat label="次数" value={cardioTotals.count} unit="次" tone="cardio" />
                  <Stat
                    label="总时长"
                    value={Math.round((cardioTotals.min / 60) * 10) / 10}
                    unit="小时"
                  />
                  <Stat label="总距离" value={cardioTotals.km} unit="km" />
                  <Stat label="平均心率" value={cardioTotals.avgHr ?? "—"} unit="bpm" />
                </div>
                <Divider className="mb-3" />
                <CardioSpark points={cardioTrend} />
              </div>
            </Card>
          ) : null}

          {/* 周期 × 体感 */}
          {phaseFeel ? (
            <Card>
              <CardHeader
                title="不同周期阶段的体感分布"
                subtitle="来自你自己勾选的体感标签"
              />
              <div className="space-y-3 px-4 pb-4">
                {(Object.keys(phaseFeel) as PhaseKey[]).map((p) => {
                  const b = phaseFeel[p];
                  const top = Object.entries(b.tags).sort((a, b2) => b2[1] - a[1]);
                  return (
                    <div key={p} className="flex items-start gap-3">
                      <div className="w-[86px] shrink-0">
                        <div className="text-[13px] font-medium">{PHASE_LABELS[p]}</div>
                        <div className="tnum text-[11.5px] text-fg-subtle">
                          {b.count} 次训练
                        </div>
                      </div>
                      <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                        {top.length ? (
                          top.slice(0, 4).map(([tag, n]) => (
                            <Pill key={tag}>
                              {FEEL_TAG_LABELS[tag as FeelTag]} ×{n}
                            </Pill>
                          ))
                        ) : (
                          <span className="text-[12.5px] text-fg-subtle">
                            {b.count ? "没有勾选体感标签" : "这个阶段还没练过"}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
                <p className="border-t border-line pt-3 text-[11.5px] leading-relaxed text-fg-subtle">
                  这些是你个人的记录分布，样本量小的时候不代表规律。
                  循力不会因为你处在某个阶段就断定你更强或更弱。
                </p>
              </div>
            </Card>
          ) : null}

          {/* 中断原因 */}
          {skipAnalysis.total > 0 ? (
            <Card>
              <CardHeader
                title="训练中断的原因"
                subtitle={`这段时间跳过了 ${skipAnalysis.total} 次`}
              />
              <div className="space-y-2 px-4 pb-4">
                {skipAnalysis.reasons.map(([reason, n]) => (
                  <div key={reason} className="flex items-center gap-3">
                    <span className="w-[84px] shrink-0 text-[13px]">{reason}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
                      <div
                        className="h-full rounded-full bg-fg-muted transition-[width] duration-500"
                        style={{ width: `${(n / skipAnalysis.total) * 100}%` }}
                      />
                    </div>
                    <span className="tnum w-6 shrink-0 text-right text-[12.5px] text-fg-muted">
                      {n}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}

          {/* 复盘备忘 */}
          {notes.length ? (
            <Card>
              <CardHeader title="历史改进备忘" subtitle="最近的一句话复盘" />
              <ul className="px-4 pb-4">
                {notes.map((l) => (
                  <li key={l.id} className="border-b border-line py-2.5 last:border-0">
                    <div className="flex items-baseline gap-2">
                      <span className="tnum shrink-0 text-[11.5px] text-fg-subtle">
                        {formatCN(l.date)}
                      </span>
                      <span className="shrink-0 text-[11.5px] font-medium text-brand">
                        {l.type === "strength"
                          ? l.slotLabel
                          : CARDIO_LABELS[l.cardioType]}
                      </span>
                    </div>
                    <p className="mt-1 text-[13px] leading-relaxed text-fg-muted">
                      {l.note}
                    </p>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
      )}
    </div>
  );
}

function pct(a: number, b: number): number {
  if (!b) return 0;
  return Math.round((a / b) * 100);
}

/* ---------------------------------- 图表 ---------------------------------- */

function ExerciseSpark({
  name,
  points,
}: {
  name: string;
  points: { date: string; topWeight: number; volume: number }[];
}) {
  const weights = points.map((p) => p.topWeight);
  const max = Math.max(...weights);
  const min = Math.min(...weights);
  const span = max - min || 1;
  const first = weights[0];
  const last = weights[weights.length - 1];
  const delta = last - first;

  const W = 100;
  const H = 30;
  const path = points
    .map((p, i) => {
      const x = (i / Math.max(points.length - 1, 1)) * W;
      const y = H - ((p.topWeight - min) / span) * (H - 4) - 2;
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-[13.5px] font-medium">{name}</span>
        <span className="tnum shrink-0 text-[12.5px] text-fg-muted">
          {last} kg
          {delta !== 0 ? (
            <span className={cn("ml-1.5", delta > 0 ? "text-cardio" : "text-fg-subtle")}>
              {delta > 0 ? "+" : ""}
              {Math.round(delta * 10) / 10}
            </span>
          ) : null}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="h-[34px] w-full"
        aria-label={`${name} 重量趋势，共 ${points.length} 次记录`}
      >
        <path d={path} fill="none" stroke="var(--brand)" strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
        {points.map((p, i) => {
          const x = (i / Math.max(points.length - 1, 1)) * W;
          const y = H - ((p.topWeight - min) / span) * (H - 4) - 2;
          return <circle key={i} cx={x} cy={y} r="1.6" fill="var(--brand)" />;
        })}
      </svg>
      <div className="tnum mt-0.5 flex justify-between text-[10.5px] text-fg-subtle">
        <span>{formatCN(points[0].date)}</span>
        <span>{points.length} 次记录</span>
        <span>{formatCN(points[points.length - 1].date)}</span>
      </div>
    </div>
  );
}

function CardioSpark({
  points,
}: {
  points: { date: string; duration: number; distance: number; pace: number }[];
}) {
  const [metric, setMetric] = useState<"duration" | "distance" | "pace">("duration");

  const usable = points.filter((p) =>
    metric === "duration" ? p.duration > 0 : metric === "distance" ? p.distance > 0 : p.pace > 0,
  );

  const values = usable.map((p) =>
    metric === "duration" ? p.duration : metric === "distance" ? p.distance : p.pace,
  );

  const labels = { duration: "时长", distance: "距离", pace: "配速" };

  if (usable.length < 2) {
    return (
      <div>
        <MetricTabs metric={metric} setMetric={setMetric} />
        <p className="py-4 text-center text-[12.5px] text-fg-subtle">
          {labels[metric]}的记录还不够画趋势，至少需要 2 次。
        </p>
      </div>
    );
  }

  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const W = 100;
  const H = 40;

  return (
    <div>
      <MetricTabs metric={metric} setMetric={setMetric} />
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="mt-2 h-[52px] w-full"
        aria-label={`有氧${labels[metric]}趋势`}
      >
        {usable.map((p, i) => {
          const v = values[i];
          const x = (i / Math.max(usable.length - 1, 1)) * W;
          // 配速越小越好，画的时候翻转一下更直观
          const norm = metric === "pace" ? 1 - (v - min) / span : (v - min) / span;
          const y = H - norm * (H - 5) - 2.5;
          const barW = Math.max(W / usable.length - 1.5, 1.2);
          return (
            <rect
              key={i}
              x={x - barW / 2}
              y={y}
              width={barW}
              height={H - y}
              rx="0.8"
              fill="var(--cardio)"
              opacity={0.85}
            />
          );
        })}
      </svg>
      <div className="tnum mt-1 flex justify-between text-[10.5px] text-fg-subtle">
        <span>{formatCN(usable[0].date)}</span>
        <span>
          最近{" "}
          {metric === "pace"
            ? formatPace(values[values.length - 1])
            : `${Math.round(values[values.length - 1] * 10) / 10}${
                metric === "duration" ? " 分钟" : " km"
              }`}
        </span>
        <span>{formatCN(usable[usable.length - 1].date)}</span>
      </div>
    </div>
  );
}

function MetricTabs({
  metric,
  setMetric,
}: {
  metric: "duration" | "distance" | "pace";
  setMetric: (m: "duration" | "distance" | "pace") => void;
}) {
  return (
    <div className="flex gap-1.5">
      {(["duration", "distance", "pace"] as const).map((m) => (
        <button
          key={m}
          type="button"
          onClick={() => setMetric(m)}
          className={cn(
            "rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors",
            metric === m
              ? "bg-cardio-soft text-cardio"
              : "text-fg-subtle hover:text-fg",
          )}
        >
          {m === "duration" ? "时长" : m === "distance" ? "距离" : "配速"}
        </button>
      ))}
    </div>
  );
}
