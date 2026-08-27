"use client";

import { useMemo, useState } from "react";
import {
  Button,
  Card,
  Chip,
  cn,
  Divider,
  Field,
  Input,
  Sheet,
  Textarea,
} from "./ui";
import { uid, useStore } from "@/lib/store";
import { formatCN } from "@/lib/date";
import { resyncSlots } from "@/lib/schedule";
import {
  CARDIO_LABELS,
  FEEL_TAG_LABELS,
  type CardioLog,
  type CardioType,
  type ExerciseEntry,
  type FeelTag,
  type ISODate,
  type PlannedSession,
  type SetEntry,
  type SplitSlot,
  type StrengthLog,
} from "@/lib/types";

type Mode = "strength" | "cardio";

/**
 * 快速记录。必填只有「部位 + 时长 + 完成状态」，
 * 动作明细放在可展开的区域里，避免每次打卡都要填一堆。
 */
export function QuickLogSheet(props: {
  open: boolean;
  onClose: () => void;
  date: ISODate;
  session?: PlannedSession | null;
  /** 从「降低强度」方案进来时，提示按实际完成的填 */
  reduced?: boolean;
  initialMode?: Mode;
}) {
  // 关闭时整个卸载表单，下次打开自然是全新的一份草稿，
  // 不需要在 effect 里逐个 setState 重置。
  if (!props.open) return null;
  return <QuickLogForm {...props} />;
}

function QuickLogForm({
  onClose,
  date,
  session,
  reduced,
  initialMode,
}: {
  open: boolean;
  onClose: () => void;
  date: ISODate;
  session?: PlannedSession | null;
  reduced?: boolean;
  initialMode?: Mode;
}) {
  const { data, dispatch } = useStore();
  const profile = data.profile!;

  const defaultMode: Mode =
    initialMode ?? (session?.kind === "cardio" ? "cardio" : "strength");

  const [mode, setMode] = useState<Mode>(defaultMode);
  const [slot, setSlot] = useState<SplitSlot>(session?.slot ?? profile.nextSlot);
  const [cardioType, setCardioType] = useState<CardioType>(
    session?.cardioType ?? profile.cardioTypes[0] ?? "run",
  );
  const [duration, setDuration] = useState("");
  const [feelTags, setFeelTags] = useState<FeelTag[]>([]);
  const [note, setNote] = useState("");
  const [detail, setDetail] = useState(false);
  const [exercises, setExercises] = useState<ExerciseEntry[]>([]);

  // 有氧字段
  const [distance, setDistance] = useState("");
  const [avgHr, setAvgHr] = useState("");
  const [maxHr, setMaxHr] = useState("");
  const [calories, setCalories] = useState("");
  const [rpe, setRpe] = useState("");

  /** 上次练同一部位的记录，用于「自动带出上次重量和改进备忘」。 */
  const lastSame = useMemo(() => {
    if (mode !== "strength") return null;
    const prior = data.logs
      .filter(
        (l): l is StrengthLog =>
          l.type === "strength" && l.slot === slot && l.date < date,
      )
      .sort((a, b) => (a.date < b.date ? 1 : -1));
    return prior[0] ?? null;
  }, [data.logs, mode, slot, date]);

  const lastCardio = useMemo(() => {
    if (mode !== "cardio") return null;
    const prior = data.logs
      .filter(
        (l): l is CardioLog =>
          l.type === "cardio" && l.cardioType === cardioType && l.date < date,
      )
      .sort((a, b) => (a.date < b.date ? 1 : -1));
    return prior[0] ?? null;
  }, [data.logs, mode, cardioType, date]);

  function toggleTag(t: FeelTag) {
    setFeelTags((prev) =>
      prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t],
    );
  }

  function prefillFromLast() {
    if (!lastSame) return;
    setDetail(true);
    setExercises(
      lastSame.exercises.map((ex) => ({
        id: uid(),
        name: ex.name,
        note: "",
        // 带出上次的重量和次数作为起点，RPE 不带（那是当下的感受）
        sets: ex.sets.map((s) => ({
          id: uid(),
          weight: s.weight,
          reps: s.reps,
        })),
      })),
    );
  }

  function save() {
    const durationMin = Number(duration) || undefined;

    if (mode === "strength") {
      const log: StrengthLog = {
        id: uid(),
        type: "strength",
        date,
        slot,
        slotLabel: profile.split.slots[slot],
        durationMin,
        exercises: exercises.filter((e) => e.name.trim()),
        feelTags,
        note: note.trim() || undefined,
        sessionId: session?.id,
        createdAt: new Date().toISOString(),
      };
      dispatch({ type: "addLog", log });
    } else {
      const dist = Number(distance) || undefined;
      const log: CardioLog = {
        id: uid(),
        type: "cardio",
        date,
        cardioType,
        durationMin: durationMin ?? 0,
        distanceKm: dist,
        paceSecPerKm:
          dist && durationMin ? Math.round((durationMin * 60) / dist) : undefined,
        avgHr: Number(avgHr) || undefined,
        maxHr: Number(maxHr) || undefined,
        calories: Number(calories) || undefined,
        rpe: Number(rpe) || undefined,
        feelTags,
        note: note.trim() || undefined,
        sessionId: session?.id,
        createdAt: new Date().toISOString(),
      };
      dispatch({ type: "addLog", log });
    }

    // 有对应计划就标记完成；没有的话补一条已完成的记录，保证统计口径一致
    const completed: PlannedSession = session
      ? { ...session, status: "done" }
      : {
          id: uid(),
          date,
          kind: mode,
          slot: mode === "strength" ? slot : undefined,
          cardioType: mode === "cardio" ? cardioType : undefined,
          status: "done",
          source: "manual",
        };

    const merged = data.sessions.some((s) => s.id === completed.id)
      ? data.sessions.map((s) => (s.id === completed.id ? completed : s))
      : [...data.sessions, completed];

    // 力量训练会改变轮次，后面已排好的 A/B/C 要跟着往后推，
    // 否则会出现「今天练推，明天还是推」。
    dispatch({
      type: "setSessions",
      sessions:
        mode === "strength"
          ? resyncSlots(merged, profile, date)
          : merged.sort((a, b) => (a.date < b.date ? -1 : 1)),
    });

    onClose();
  }

  const canSave = mode === "strength" ? true : Number(duration) > 0;

  return (
    <Sheet
      open
      onClose={onClose}
      title={`记录训练 · ${formatCN(date)}`}
      footer={
        <Button variant="primary" size="lg" full disabled={!canSave} onClick={save}>
          保存记录
        </Button>
      }
    >
      <div className="space-y-5">
        {/* 类型切换 */}
        <div className="flex gap-2">
          <Chip active={mode === "strength"} onClick={() => setMode("strength")}>
            力量训练
          </Chip>
          <Chip
            active={mode === "cardio"}
            tone="cardio"
            onClick={() => setMode("cardio")}
          >
            有氧训练
          </Chip>
        </div>

        {reduced ? (
          <Card className="border-brand-line bg-brand-soft/50 p-3 text-[12.5px] leading-relaxed text-fg-muted">
            你选择了降低强度。记录时按实际完成的填，别按原计划填——
            这样趋势才有参考价值。
          </Card>
        ) : null}

        {mode === "strength" ? (
          <>
            <Field label="训练部位" required group>
              <div className="flex gap-2">
                {(["A", "B", "C"] as SplitSlot[]).map((s) => (
                  <Chip key={s} active={slot === s} onClick={() => setSlot(s)}>
                    {profile.split.slots[s]}
                  </Chip>
                ))}
              </div>
            </Field>

            {lastSame ? (
              <Card className="p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[12px] font-medium text-fg-subtle">
                      上次练{lastSame.slotLabel} · {formatCN(lastSame.date)}
                    </div>
                    {lastSame.feelTags.length ? (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {lastSame.feelTags.map((t) => (
                          <span
                            key={t}
                            className="rounded-full bg-surface-2 px-2 py-0.5 text-[11.5px] text-fg-muted"
                          >
                            {FEEL_TAG_LABELS[t]}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    {lastSame.note ? (
                      <p className="mt-1.5 text-[12.5px] leading-relaxed text-fg-muted">
                        「{lastSame.note}」
                      </p>
                    ) : null}
                    {lastSame.exercises.length ? (
                      <p className="tnum mt-1.5 text-[12px] text-fg-subtle">
                        {lastSame.exercises
                          .slice(0, 3)
                          .map((e) => {
                            const top = e.sets.reduce(
                              (m, s) => Math.max(m, s.weight ?? 0),
                              0,
                            );
                            return top ? `${e.name} ${top}kg` : e.name;
                          })
                          .join(" · ")}
                      </p>
                    ) : null}
                  </div>
                  {lastSame.exercises.length ? (
                    <Button size="sm" onClick={prefillFromLast} className="shrink-0">
                      带出上次
                    </Button>
                  ) : null}
                </div>
              </Card>
            ) : null}
          </>
        ) : (
          <>
            <Field label="有氧类型" required group>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(CARDIO_LABELS) as CardioType[]).map((c) => (
                  <Chip
                    key={c}
                    tone="cardio"
                    active={cardioType === c}
                    onClick={() => setCardioType(c)}
                  >
                    {CARDIO_LABELS[c]}
                  </Chip>
                ))}
              </div>
            </Field>
            {lastCardio ? (
              <Card className="p-3 text-[12.5px] text-fg-muted">
                上次{CARDIO_LABELS[lastCardio.cardioType]} ·{" "}
                {formatCN(lastCardio.date)} · {lastCardio.durationMin} 分钟
                {lastCardio.distanceKm ? ` · ${lastCardio.distanceKm} km` : ""}
              </Card>
            ) : null}
          </>
        )}

        <Field label="训练时长" hint="分钟" required={mode === "cardio"}>
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            max={600}
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
            placeholder="45"
          />
        </Field>

        {mode === "cardio" ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="距离" hint="km">
                <Input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  value={distance}
                  onChange={(e) => setDistance(e.target.value)}
                  placeholder="5.0"
                />
              </Field>
              <Field label="主观强度" hint="1–10">
                <Input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={10}
                  value={rpe}
                  onChange={(e) => setRpe(e.target.value)}
                  placeholder="6"
                />
              </Field>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Field label="平均心率">
                <Input
                  type="number"
                  inputMode="numeric"
                  value={avgHr}
                  onChange={(e) => setAvgHr(e.target.value)}
                  placeholder="—"
                />
              </Field>
              <Field label="最高心率">
                <Input
                  type="number"
                  inputMode="numeric"
                  value={maxHr}
                  onChange={(e) => setMaxHr(e.target.value)}
                  placeholder="—"
                />
              </Field>
              <Field label="热量" hint="kcal">
                <Input
                  type="number"
                  inputMode="numeric"
                  value={calories}
                  onChange={(e) => setCalories(e.target.value)}
                  placeholder="—"
                />
              </Field>
            </div>
          </>
        ) : null}

        {/* 体感标签 */}
        <Field label="今日体感" group>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(FEEL_TAG_LABELS) as FeelTag[]).map((t) => (
              <Chip key={t} active={feelTags.includes(t)} onClick={() => toggleTag(t)}>
                {FEEL_TAG_LABELS[t]}
              </Chip>
            ))}
          </div>
        </Field>

        <Field label="一句话复盘" hint="下次练同样的部位会自动显示给你">
          <Textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="深蹲发力比上次稳定，但最后两组核心有些松。"
            maxLength={200}
          />
        </Field>

        {/* 动作明细 */}
        {mode === "strength" ? (
          <div>
            <Divider className="mb-4" />
            {!detail && exercises.length === 0 ? (
              <button
                type="button"
                onClick={() => {
                  setDetail(true);
                  setExercises([blankExercise()]);
                }}
                className="w-full rounded-[13px] border border-dashed border-line-strong py-3 text-[13px] font-medium text-fg-muted transition-colors hover:border-brand hover:text-brand"
              >
                + 记录动作明细（选填）
              </button>
            ) : (
              <ExerciseEditor value={exercises} onChange={setExercises} />
            )}
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}

function blankExercise(): ExerciseEntry {
  return { id: uid(), name: "", sets: [{ id: uid() }] };
}

function ExerciseEditor({
  value,
  onChange,
}: {
  value: ExerciseEntry[];
  onChange: (v: ExerciseEntry[]) => void;
}) {
  const update = (id: string, patch: Partial<ExerciseEntry>) =>
    onChange(value.map((e) => (e.id === id ? { ...e, ...patch } : e)));

  const updateSet = (exId: string, setId: string, patch: Partial<SetEntry>) =>
    onChange(
      value.map((e) =>
        e.id === exId
          ? {
              ...e,
              sets: e.sets.map((s) => (s.id === setId ? { ...s, ...patch } : s)),
            }
          : e,
      ),
    );

  return (
    <div className="space-y-3">
      <div className="text-[13px] font-medium">动作明细</div>

      {value.map((ex, i) => (
        <Card key={ex.id} className="overflow-hidden">
          <div className="flex items-center gap-2 border-b border-line bg-surface-2/50 px-3 py-2">
            <span className="tnum text-[12px] font-semibold text-fg-subtle">
              {i + 1}
            </span>
            <Input
              value={ex.name}
              onChange={(e) => update(ex.id, { name: e.target.value })}
              placeholder="动作名称，例如 杠铃深蹲"
              className="h-9 border-0 bg-transparent px-0 py-0 text-[14px] font-medium focus:ring-0"
            />
            <button
              type="button"
              onClick={() => onChange(value.filter((e) => e.id !== ex.id))}
              aria-label="删除动作"
              className="shrink-0 rounded-full p-1 text-fg-subtle transition-colors hover:bg-danger-soft hover:text-danger"
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
                <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
          </div>

          <div className="px-3 py-2">
            <div className="tnum mb-1 grid grid-cols-[24px_1fr_1fr_1fr_28px] gap-1.5 text-[11px] text-fg-subtle">
              <span>组</span>
              <span>重量 kg</span>
              <span>次数</span>
              <span>RPE</span>
              <span />
            </div>
            {ex.sets.map((s, si) => (
              <div
                key={s.id}
                className="mb-1.5 grid grid-cols-[24px_1fr_1fr_1fr_28px] items-center gap-1.5"
              >
                <span className="tnum text-[12px] text-fg-subtle">{si + 1}</span>
                <CompactInput
                  value={s.weight ?? ""}
                  onChange={(v) => updateSet(ex.id, s.id, { weight: v })}
                  step="0.5"
                />
                <CompactInput
                  value={s.reps ?? ""}
                  onChange={(v) => updateSet(ex.id, s.id, { reps: v })}
                />
                <CompactInput
                  value={s.rpe ?? ""}
                  onChange={(v) => updateSet(ex.id, s.id, { rpe: v })}
                  step="0.5"
                  max={10}
                />
                <button
                  type="button"
                  onClick={() =>
                    update(ex.id, { sets: ex.sets.filter((x) => x.id !== s.id) })
                  }
                  disabled={ex.sets.length === 1}
                  aria-label="删除该组"
                  className="grid size-7 place-items-center rounded-md text-fg-subtle transition-colors hover:bg-surface-2 disabled:opacity-30"
                >
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden>
                    <path d="M3.5 8h9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  </svg>
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                update(ex.id, {
                  sets: [
                    ...ex.sets,
                    // 新组默认沿用上一组的重量和次数，减少重复输入
                    { ...ex.sets[ex.sets.length - 1], id: uid(), rpe: undefined },
                  ],
                })
              }
              className="mt-1 w-full rounded-[9px] border border-dashed border-line py-1.5 text-[12px] text-fg-muted transition-colors hover:border-brand hover:text-brand"
            >
              + 加一组
            </button>
          </div>
        </Card>
      ))}

      <button
        type="button"
        onClick={() => onChange([...value, blankExercise()])}
        className="w-full rounded-[13px] border border-dashed border-line-strong py-2.5 text-[13px] font-medium text-fg-muted transition-colors hover:border-brand hover:text-brand"
      >
        + 加一个动作
      </button>
    </div>
  );
}

function CompactInput({
  value,
  onChange,
  step,
  max,
}: {
  value: number | "";
  onChange: (v: number | undefined) => void;
  step?: string;
  max?: number;
}) {
  return (
    <input
      type="number"
      inputMode="decimal"
      step={step}
      max={max}
      value={value}
      onChange={(e) => {
        const n = Number(e.target.value);
        onChange(e.target.value === "" || Number.isNaN(n) ? undefined : n);
      }}
      className={cn(
        "tnum h-9 w-full rounded-[9px] border border-line bg-surface px-2 text-center text-[14px]",
        "focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20",
      )}
    />
  );
}
