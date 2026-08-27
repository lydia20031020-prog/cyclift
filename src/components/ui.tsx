import type { ReactNode } from "react";

export function cn(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

/* ---------------------------------- Card ---------------------------------- */

export function Card({
  children,
  className,
  as: Tag = "div",
}: {
  children: ReactNode;
  className?: string;
  as?: "div" | "section" | "article" | "li";
}) {
  return (
    <Tag
      className={cn(
        "rounded-[16px] border border-line bg-surface shadow-card",
        className,
      )}
    >
      {children}
    </Tag>
  );
}

export function CardHeader({
  title,
  subtitle,
  action,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 px-4 pt-4 pb-2">
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
        {subtitle ? (
          <p className="mt-0.5 text-[13px] leading-snug text-fg-muted">
            {subtitle}
          </p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

/* --------------------------------- Section -------------------------------- */

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <h3 className="px-1 pb-2 text-[12px] font-medium uppercase tracking-[0.08em] text-fg-subtle">
      {children}
    </h3>
  );
}

/* --------------------------------- Button --------------------------------- */

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "lg";

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-brand text-brand-fg hover:bg-brand-hover active:scale-[0.985] border border-transparent",
  secondary:
    "bg-surface text-fg border border-line-strong hover:bg-surface-2 active:scale-[0.985]",
  ghost: "bg-transparent text-fg-muted hover:bg-surface-2 hover:text-fg border border-transparent",
  danger:
    "bg-danger-soft text-danger border border-transparent hover:brightness-95 active:scale-[0.985]",
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-[13px] rounded-[9px]",
  md: "h-10 px-4 text-[14px] rounded-[11px]",
  lg: "h-12 px-5 text-[15px] rounded-[13px]",
};

export function Button({
  children,
  variant = "secondary",
  size = "md",
  className,
  full,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  full?: boolean;
}) {
  return (
    <button
      {...rest}
      className={cn(
        "inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap font-medium",
        "transition-[background-color,transform,color,opacity] duration-150",
        "disabled:pointer-events-none disabled:opacity-45",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
        BUTTON_VARIANTS[variant],
        BUTTON_SIZES[size],
        full && "w-full",
        className,
      )}
    >
      {children}
    </button>
  );
}

/* ----------------------------------- Pill --------------------------------- */

export type Tone = "brand" | "cycle" | "cardio" | "rest" | "neutral";

const PILL_TONES: Record<Tone, string> = {
  brand: "bg-brand-soft text-brand border-brand-line",
  cycle: "bg-cycle-soft text-cycle border-cycle-line",
  cardio: "bg-cardio-soft text-cardio border-cardio-line",
  rest: "bg-rest-soft text-rest border-rest-line",
  neutral: "bg-surface-2 text-fg-muted border-line",
};

export function Pill({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-[3px] text-[12px] font-medium leading-none",
        PILL_TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Dot({ tone }: { tone: Tone }) {
  const bg: Record<Tone, string> = {
    brand: "bg-brand",
    cycle: "bg-cycle",
    cardio: "bg-cardio",
    rest: "bg-rest",
    neutral: "bg-fg-subtle",
  };
  return <span className={cn("size-[6px] shrink-0 rounded-full", bg[tone])} />;
}

/* ---------------------------------- Stat ---------------------------------- */

export function Stat({
  label,
  value,
  unit,
  hint,
  tone = "neutral",
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  hint?: ReactNode;
  tone?: Tone;
}) {
  const color: Record<Tone, string> = {
    brand: "text-brand",
    cycle: "text-cycle",
    cardio: "text-cardio",
    rest: "text-rest",
    neutral: "text-fg",
  };
  return (
    <div className="min-w-0">
      <div className="text-[12px] font-medium text-fg-muted">{label}</div>
      <div className="mt-1 flex items-baseline gap-1">
        <span className={cn("tnum text-[24px] font-semibold leading-none tracking-tight", color[tone])}>
          {value}
        </span>
        {unit ? (
          <span className="text-[12px] font-medium text-fg-subtle">{unit}</span>
        ) : null}
      </div>
      {hint ? (
        <div className="mt-1 text-[12px] leading-snug text-fg-subtle">{hint}</div>
      ) : null}
    </div>
  );
}

/* --------------------------------- Progress ------------------------------- */

export function ProgressBar({
  value,
  max,
  projected,
  tone = "brand",
}: {
  value: number;
  max: number;
  /** 若剩余计划全部完成的预计值，画成半透明的延伸段 */
  projected?: number;
  tone?: Tone;
}) {
  const safeMax = Math.max(max, 1);
  const pct = Math.min(100, (value / safeMax) * 100);
  const projPct =
    projected !== undefined
      ? Math.min(100, (Math.max(projected, value) / safeMax) * 100)
      : pct;

  const fill: Record<Tone, string> = {
    brand: "bg-brand",
    cycle: "bg-cycle",
    cardio: "bg-cardio",
    rest: "bg-rest",
    neutral: "bg-fg-subtle",
  };

  return (
    <div className="relative h-2 w-full overflow-hidden rounded-full bg-surface-2">
      <div
        className={cn("absolute inset-y-0 left-0 rounded-full opacity-30 transition-[width] duration-500", fill[tone])}
        style={{ width: `${projPct}%` }}
      />
      <div
        className={cn("absolute inset-y-0 left-0 rounded-full transition-[width] duration-500", fill[tone])}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

/* ---------------------------------- Empty --------------------------------- */

export function EmptyState({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center">
      <p className="text-[14px] font-medium text-fg-muted">{title}</p>
      {hint ? (
        <p className="max-w-[34ch] text-[13px] leading-relaxed text-fg-subtle">
          {hint}
        </p>
      ) : null}
      {action ? <div className="pt-2">{action}</div> : null}
    </div>
  );
}

/* ---------------------------------- Field --------------------------------- */

/**
 * 表单字段。
 *
 * children 是单个输入控件时用 <label> 包住，点标题能聚焦。
 * children 是一组按钮（Chip / ScaleInput / 星期选择）时必须传 group，
 * 因为 <label> 里嵌 <button> 是无效 HTML，会让这些按钮从可访问性树里消失，
 * 读屏用户根本触达不到。
 */
export function Field({
  label,
  hint,
  children,
  required,
  group,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  required?: boolean;
  /** children 里含按钮时必须为 true */
  group?: boolean;
}) {
  const head = (
    <div className="mb-1.5 flex items-baseline gap-1.5">
      <span className="text-[13px] font-medium">{label}</span>
      {required ? <span className="text-[12px] text-brand">必填</span> : null}
      {hint ? <span className="text-[12px] text-fg-subtle">{hint}</span> : null}
    </div>
  );

  if (group) {
    return (
      <div role="group" aria-label={label} className="block">
        {head}
        {children}
      </div>
    );
  }

  return (
    <label className="block">
      {head}
      {children}
    </label>
  );
}

const INPUT_BASE =
  "w-full rounded-[11px] border border-line bg-surface px-3 py-2.5 text-[15px] " +
  "placeholder:text-fg-subtle transition-colors " +
  "focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20";

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(INPUT_BASE, props.className)} />;
}

export function Textarea(
  props: React.TextareaHTMLAttributes<HTMLTextAreaElement>,
) {
  return (
    <textarea
      {...props}
      className={cn(INPUT_BASE, "min-h-[80px] resize-y leading-relaxed", props.className)}
    />
  );
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={cn(INPUT_BASE, "appearance-none bg-no-repeat pr-9", props.className)}
      style={{
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1 1.5 6 6.5 11 1.5' stroke='%239a948c' stroke-width='1.6' fill='none' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\")",
        backgroundPosition: "right 12px center",
        ...props.style,
      }}
    />
  );
}

/* -------------------------------- Chip group ------------------------------ */

export function Chip({
  active,
  children,
  onClick,
  tone = "brand",
  className,
}: {
  active: boolean;
  children: ReactNode;
  onClick: () => void;
  tone?: Tone;
  className?: string;
}) {
  const activeTone: Record<Tone, string> = {
    brand: "border-brand bg-brand-soft text-brand",
    cycle: "border-cycle bg-cycle-soft text-cycle",
    cardio: "border-cardio bg-cardio-soft text-cardio",
    rest: "border-rest bg-rest-soft text-rest",
    neutral: "border-line-strong bg-surface-2 text-fg",
  };
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-full border px-3 py-1.5 text-[13px] font-medium transition-all duration-150",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
        active
          ? activeTone[tone]
          : "border-line bg-surface text-fg-muted hover:border-line-strong hover:text-fg",
        className,
      )}
    >
      {children}
    </button>
  );
}

/* ---------------------------------- Scale --------------------------------- */

/** 1–5 的分段选择器，用于状态自评。 */
export function ScaleInput({
  value,
  onChange,
  lowLabel,
  highLabel,
  invert,
}: {
  value: number;
  onChange: (n: number) => void;
  lowLabel: string;
  highLabel: string;
  /** true 表示高分是负面（酸痛、不适） */
  invert?: boolean;
}) {
  return (
    <div>
      <div className="flex gap-1.5">
        {[1, 2, 3, 4, 5].map((n) => {
          const selected = value === n;
          const bad = invert ? n >= 4 : n <= 2;
          return (
            <button
              key={n}
              type="button"
              onClick={() => onChange(n)}
              aria-label={`${n} 分`}
              aria-pressed={selected}
              className={cn(
                "tnum h-11 flex-1 rounded-[11px] border text-[15px] font-semibold transition-all duration-150",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                selected
                  ? bad
                    ? "border-transparent bg-fg-muted text-bg"
                    : "border-transparent bg-brand text-brand-fg"
                  : "border-line bg-surface text-fg-subtle hover:border-line-strong hover:text-fg",
              )}
            >
              {n}
            </button>
          );
        })}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-fg-subtle">
        <span>{lowLabel}</span>
        <span>{highLabel}</span>
      </div>
    </div>
  );
}

/* --------------------------------- Divider -------------------------------- */

export function Divider({ className }: { className?: string }) {
  return <div className={cn("h-px bg-line", className)} />;
}

/* ---------------------------------- Sheet --------------------------------- */

export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div
        className="animate-fade absolute inset-0 bg-black/45 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          "animate-sheet safe-bottom relative flex max-h-[88vh] w-full flex-col",
          "rounded-t-[22px] border border-line bg-surface shadow-pop",
          "sm:max-w-[520px] sm:rounded-[20px]",
        )}
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3.5">
          <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="-mr-1 grid size-8 place-items-center rounded-full text-fg-subtle transition-colors hover:bg-surface-2 hover:text-fg"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
              <path
                d="M4 4l8 8M12 4l-8 8"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">{children}</div>
        {footer ? (
          <div className="border-t border-line px-4 py-3">{footer}</div>
        ) : null}
      </div>
    </div>
  );
}
