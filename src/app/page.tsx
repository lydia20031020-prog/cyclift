"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Button,
  Card,
  CardHeader,
  cn,
  Divider,
  Pill,
  ProgressBar,
  ScaleInput,
  Sheet,
  Stat,
  type Tone,
} from "@/components/ui";
import { useStore } from "@/lib/store";
import {
  formatCN,
  relativeCN,
  today,
} from "@/lib/date";
import { PHASE_NOTES, periodDayLabel } from "@/lib/cycle";
import { buildSuggestion, scoreBand, type PlanChoice } from "@/lib/suggest";
import { deferSession, weekProgress } from "@/lib/schedule";
import {
  PHASE_LABELS,
  READINESS_FIELDS,
  type PlannedSession,
  type Readiness,
  type ReadinessField,
} from "@/lib/types";
import { QuickLogSheet } from "@/components/quick-log";

const DEFAULT_READINESS: Omit<Readiness, "date" | "createdAt"> = {
  energy: 3,
  sleep: 3,
  soreness: 2,
  periodDiscomfort: 1,
  motivation: 3,
};

export default function TodayPage() {
  const { data, dispatch } = useStore();
  const profile = data.profile!;
  const date = today();

  const [checkinOpen, setCheckinOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [choice, setChoice] = useState<PlanChoice | null>(null);

  const readiness = data.readiness.find((r) => r.date === date) ?? null;

  const suggestion = useMemo(
    () =>
      buildSuggestion(
        { profile, periods: data.periods, sessions: data.sessions, readiness },
        date,
      ),
    [profile, data.periods, data.sessions, readiness, date],
  );

  const progress = useMemo(
    () => weekProgress(data.sessions, profile, date),
    [data.sessions, profile, date],
  );

  /** 下一次还没做的力量训练 —— 今天练完之后要指向明天那一轮，而不是今天的。 */
  const nextStrength = useMemo(
    () =>
      data.sessions
        .filter(
          (s) => s.kind === "strength" && s.status === "planned" && s.date >= date,
        )
        .sort((a, b) => (a.date < b.date ? -1 : 1))[0] ?? null,
    [data.sessions, date],
  );

  const nextStrengthLabel = nextStrength?.slot
    ? profile.split.slots[nextStrength.slot]
    : "—";
  const nextStrengthHint = nextStrength
    ? nextStrength.date === date
      ? "就是今天"
      : relativeCN(nextStrength.date)
    : "还没排";

  const activeChoice = choice ?? suggestion.recommended;
  const doneToday = suggestion.planned?.status === "done";
  const cycle = suggestion.cycle;
  const showCycle = profile.cycle.trackCycle;

  function markRest() {
    if (!suggestion.planned) return;
    // 顺延而不是丢弃：轮次不变，只是往后挪到下一个可训练日
    const moved = deferSession(data.sessions, suggestion.planned.id, profile);
    dispatch({ type: "setSessions", sessions: moved });
    setChoice(null);
  }

  return (
    <div className="mx-auto w-full max-w-[620px] px-4 pt-5 md:max-w-none md:px-0 md:pt-0">
      <Header profile={profile} date={date} />

      {/* 周期状态 */}
      {showCycle ? (
        <Card className="mb-3 overflow-hidden">
          <div className="flex items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Pill tone="cycle">{PHASE_LABELS[cycle.phase]}</Pill>
                <span className="tnum text-[13px] font-medium text-fg-muted">
                  {periodDayLabel(cycle)}
                </span>
              </div>
              <p className="mt-2 text-[13px] leading-relaxed text-fg-muted">
                {PHASE_NOTES[cycle.phase]}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <div className="text-[11px] text-fg-subtle">下次预计</div>
              <div className="tnum mt-0.5 text-[15px] font-semibold text-cycle">
                {formatCN(cycle.nextPeriodStart)}
              </div>
              <div className="text-[11px] text-fg-subtle">
                {relativeCN(cycle.nextPeriodStart)}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 border-t border-line bg-surface-2/60 px-4 py-2 text-[11.5px] text-fg-subtle">
            <span
              className={cn(
                "size-[6px] rounded-full",
                cycle.confidence === "high"
                  ? "bg-cardio"
                  : cycle.confidence === "medium"
                    ? "bg-brand"
                    : "bg-fg-subtle",
              )}
            />
            预测依据：{cycle.basis}
            {cycle.confidence !== "high"
              ? ` · 区间 ${formatCN(cycle.nextPeriodRange[0])}–${formatCN(cycle.nextPeriodRange[1])}`
              : ""}
          </div>
        </Card>
      ) : null}

      {/* 今日训练决策 */}
      <Card className="mb-3">
        <div className="p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[12px] font-medium text-fg-subtle">今天原定</div>
              <h1 className="mt-1 text-[27px] font-semibold leading-none tracking-tight">
                {suggestion.plannedLabel}
              </h1>
              {suggestion.planned?.kind === "strength" && suggestion.planned.slot ? (
                <p className="mt-2 text-[13px] text-fg-muted">
                  三分化轮次 · 第 {suggestion.planned.slot} 组
                </p>
              ) : null}
            </div>
            {doneToday ? (
              <Pill tone="cardio">已完成</Pill>
            ) : suggestion.score !== null ? (
              <ScoreRing score={suggestion.score} />
            ) : null}
          </div>

          {doneToday ? (
            <p className="mt-4 text-[13.5px] leading-relaxed text-fg-muted">
              今天已经练完了。休息、补水、好好吃饭。
            </p>
          ) : (
            <>
              {!readiness ? (
                <div className="mt-4 rounded-[13px] border border-brand-line bg-brand-soft/50 p-3.5">
                  <p className="text-[13px] leading-relaxed text-fg">
                    先花 20 秒记一下今天的状态，建议会更贴合你现在的身体。
                  </p>
                  <Button
                    variant="primary"
                    size="sm"
                    className="mt-2.5"
                    onClick={() => setCheckinOpen(true)}
                  >
                    开始状态评估
                  </Button>
                </div>
              ) : null}

              {/* 三个方案 */}
              <div className="mt-4 space-y-2">
                {suggestion.options.map((opt) => {
                  const active = activeChoice === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setChoice(opt.key)}
                      className={cn(
                        "w-full rounded-[13px] border p-3.5 text-left transition-all duration-150",
                        active
                          ? "border-brand bg-brand-soft"
                          : "border-line bg-surface hover:border-line-strong",
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            "grid size-[18px] shrink-0 place-items-center rounded-full border-2 transition-colors",
                            active ? "border-brand" : "border-line-strong",
                          )}
                        >
                          {active ? (
                            <span className="size-[8px] rounded-full bg-brand" />
                          ) : null}
                        </span>
                        <span
                          className={cn(
                            "text-[14px] font-semibold",
                            active && "text-brand",
                          )}
                        >
                          {opt.title}
                        </span>
                        {opt.recommended ? (
                          <Pill tone="brand" className="ml-auto">
                            推荐
                          </Pill>
                        ) : null}
                      </div>
                      <p className="mt-1.5 pl-[26px] text-[12.5px] leading-relaxed text-fg-muted">
                        {opt.detail}
                      </p>
                      <p className="mt-1 pl-[26px] text-[11.5px] text-fg-subtle">
                        {opt.intensity}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* 推荐理由 */}
              {suggestion.reasons.length ? (
                <div className="mt-3.5 rounded-[13px] bg-surface-2 p-3.5">
                  <div className="text-[12px] font-semibold text-fg-muted">
                    为什么这样推荐
                  </div>
                  <ul className="mt-1.5 space-y-1">
                    {suggestion.reasons.map((r, i) => (
                      <li
                        key={i}
                        className="flex gap-2 text-[12.5px] leading-relaxed text-fg-muted"
                      >
                        <span className="text-fg-subtle">·</span>
                        <span>{r}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2.5 border-t border-line pt-2.5 text-[11.5px] leading-relaxed text-fg-subtle">
                    这是根据你自己记录的状态给的参考，不是医学建议。
                    最终练什么、练多少，由你决定。
                  </p>
                </div>
              ) : null}

              <div className="mt-4 flex gap-2.5">
                {activeChoice === "recover" ? (
                  <Button variant="primary" size="lg" full onClick={markRest}>
                    今天休息 · 计划顺延
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="lg"
                    full
                    onClick={() => setLogOpen(true)}
                  >
                    开始训练
                  </Button>
                )}
                <Button size="lg" className="shrink-0 whitespace-nowrap" onClick={() => setCheckinOpen(true)}>
                  {readiness ? "改评估" : "评估"}
                </Button>
              </div>
            </>
          )}
        </div>
      </Card>

      {/* 目标完成度 */}
      <Card className="mb-3">
        <CardHeader
          title="目标完成度"
          subtitle={`本周已完成 ${progress.strengthDone + progress.cardioDone} / ${progress.strengthGoal + progress.cardioGoal} 次`}
          action={
            <Link
              href="/insights"
              className="text-[13px] font-medium text-brand hover:underline"
            >
              看趋势
            </Link>
          }
        />
        <div className="space-y-4 px-4 pb-4 pt-1">
          <GoalRow
            label="力量训练"
            tone="brand"
            done={progress.strengthDone}
            projected={progress.strengthProjected}
            goal={progress.strengthGoal}
            gap={progress.strengthGap}
          />
          <GoalRow
            label="有氧训练"
            tone="cardio"
            done={progress.cardioDone}
            projected={progress.cardioProjected}
            goal={progress.cardioGoal}
            gap={progress.cardioGap}
          />
          <Divider />
          <div className="grid grid-cols-3 gap-3">
            <Stat
              label="本周剩余可训练日"
              value={progress.remainingSlots}
              unit="天"
            />
            <Stat
              label="A / B / C 完成"
              value={`${progress.slotBalance.A}·${progress.slotBalance.B}·${progress.slotBalance.C}`}
            />
            <Stat
              label="下一轮"
              value={nextStrengthLabel}
              hint={nextStrengthHint}
            />
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title="接下来几天" />
        <UpcomingList sessions={data.sessions} />
      </Card>

      <CheckinSheet
        open={checkinOpen}
        onClose={() => setCheckinOpen(false)}
        date={date}
        existing={readiness}
        onSave={(r) => {
          dispatch({ type: "setReadiness", readiness: r });
          setChoice(null);
          setCheckinOpen(false);
        }}
      />

      <QuickLogSheet
        open={logOpen}
        onClose={() => setLogOpen(false)}
        date={date}
        session={suggestion.planned}
        reduced={activeChoice === "reduced"}
      />
    </div>
  );
}

/* ---------------------------------- 子组件 --------------------------------- */

function Header({ profile, date }: { profile: { nickname?: string }; date: string }) {
  const hour = new Date().getHours();
  const greeting =
    hour < 6 ? "凌晨好" : hour < 11 ? "早上好" : hour < 14 ? "中午好" : hour < 18 ? "下午好" : "晚上好";
  return (
    <div className="mb-4 flex items-baseline justify-between">
      <div>
        <h1 className="text-[15px] font-semibold tracking-tight">
          {greeting}
          {profile.nickname ? `，${profile.nickname}` : ""}
        </h1>
        <p className="mt-0.5 text-[12.5px] text-fg-subtle">{formatCN(date)}</p>
      </div>
      <Link
        href="/settings"
        className="text-[12.5px] text-fg-subtle transition-colors hover:text-fg md:hidden"
      >
        设置
      </Link>
    </div>
  );
}

function ScoreRing({ score }: { score: number }) {
  const band = scoreBand(score);
  const color =
    band === "good" ? "var(--cardio)" : band === "ok" ? "var(--brand)" : "var(--fg-muted)";
  const r = 22;
  const c = 2 * Math.PI * r;
  const label = band === "good" ? "状态不错" : band === "ok" ? "一般" : "偏低";

  return (
    <div className="shrink-0 text-center">
      <div className="relative size-[54px]">
        <svg viewBox="0 0 54 54" className="size-full -rotate-90" aria-hidden>
          <circle cx="27" cy="27" r={r} fill="none" stroke="var(--line)" strokeWidth="4" />
          <circle
            cx="27"
            cy="27"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - score / 100)}
            className="transition-[stroke-dashoffset] duration-700"
          />
        </svg>
        <span className="tnum absolute inset-0 grid place-items-center text-[15px] font-semibold">
          {score}
        </span>
      </div>
      <div className="mt-1 text-[11px] text-fg-subtle">{label}</div>
    </div>
  );
}

function GoalRow({
  label,
  tone,
  done,
  projected,
  goal,
  gap,
}: {
  label: string;
  tone: Tone;
  done: number;
  projected: number;
  goal: number;
  gap: number;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-[13px] font-medium">{label}</span>
        <span className="tnum text-[13px] text-fg-muted">
          <span className="font-semibold text-fg">{done}</span> / {goal} 次
        </span>
      </div>
      <ProgressBar value={done} max={goal} projected={projected} tone={tone} />
      <p className="mt-1.5 text-[11.5px] text-fg-subtle">
        {gap === 0
          ? `按现有安排能达成目标（含已排的 ${projected - done} 次）`
          : `已排 ${projected - done} 次，还差 ${gap} 次达成目标`}
      </p>
    </div>
  );
}

function UpcomingList({ sessions }: { sessions: PlannedSession[] }) {
  const { data } = useStore();
  const profile = data.profile!;
  const now = today();
  const upcoming = sessions
    .filter((s) => s.date > now && s.status === "planned")
    .slice(0, 5);

  if (!upcoming.length) {
    return (
      <p className="px-4 pb-4 text-[13px] text-fg-subtle">
        接下来没有已排的训练，去日历里安排一下。
      </p>
    );
  }

  return (
    <ul className="px-4 pb-3">
      {upcoming.map((s) => {
        const tone: Tone = s.kind === "strength" ? "brand" : "cardio";
        const label =
          s.kind === "strength" && s.slot
            ? `${profile.split.slots[s.slot]}（${s.slot}）`
            : s.cardioType
              ? CARDIO_TEXT[s.cardioType]
              : "训练";
        return (
          <li
            key={s.id}
            className="flex items-center gap-3 border-b border-line py-2.5 last:border-0"
          >
            <Pill tone={tone}>{s.kind === "strength" ? "力量" : "有氧"}</Pill>
            <span className="flex-1 text-[13.5px] font-medium">{label}</span>
            <span className="tnum text-[12.5px] text-fg-subtle">
              {formatCN(s.date)} · {relativeCN(s.date)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const CARDIO_TEXT: Record<string, string> = {
  run: "跑步",
  bike: "骑行",
  swim: "游泳",
  incline: "爬坡",
  rope: "跳绳",
  row: "划船机",
  walk: "快走",
  other: "有氧",
};

function CheckinSheet({
  open,
  onClose,
  date,
  existing,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  date: string;
  existing: Readiness | null;
  onSave: (r: Readiness) => void;
}) {
  const [v, setV] = useState(() => ({ ...DEFAULT_READINESS, ...existing }));

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="今天状态怎么样"
      footer={
        <Button
          variant="primary"
          size="lg"
          full
          onClick={() =>
            onSave({
              ...(v as Omit<Readiness, "date" | "createdAt">),
              date,
              createdAt: new Date().toISOString(),
            })
          }
        >
          保存并更新建议
        </Button>
      }
    >
      <p className="mb-4 text-[13px] leading-relaxed text-fg-muted">
        凭直觉打分就行，不用纠结。这些只用来给今天的训练建议，随时可以改。
      </p>
      <div className="space-y-5">
        {READINESS_FIELDS.map((f) => (
          <div key={f.key}>
            <div className="mb-2 text-[13.5px] font-medium">{f.label}</div>
            <ScaleInput
              value={v[f.key as ReadinessField] as number}
              onChange={(n) => setV((prev) => ({ ...prev, [f.key]: n }))}
              lowLabel={f.low}
              highLabel={f.high}
              invert={f.invert}
            />
          </div>
        ))}
      </div>
    </Sheet>
  );
}
