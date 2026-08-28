"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useStore } from "@/lib/store";
import { useThemeSync } from "./theme";
import { cn } from "./ui";
import { Onboarding } from "./onboarding";

const TABS = [
  { href: "/", label: "今日", icon: TodayIcon },
  { href: "/calendar", label: "日历", icon: CalendarIcon },
  { href: "/log", label: "记录", icon: LogIcon },
  { href: "/insights", label: "洞察", icon: InsightsIcon },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  useThemeSync();
  const { data, ready, storageBlocked } = useStore();
  const pathname = usePathname();

  // 后台有独立布局，也不能被普通用户的引导状态拦截。
  if (pathname.startsWith("/admin")) return <>{children}</>;

  // hydrate 之前不渲染内容，否则会先闪一帧「未设置」再跳到主界面
  if (!ready) {
    return (
      <div className="grid min-h-dvh place-items-center bg-bg">
        <Wordmark className="opacity-40" />
      </div>
    );
  }

  if (!data.profile) return <Onboarding />;

  return (
    <div className="min-h-dvh bg-bg">
      {storageBlocked ? (
        <div className="bg-danger-soft px-4 py-2 text-center text-[12px] text-danger">
          浏览器阻止了本地存储，这次的记录在关闭页面后会丢失。
        </div>
      ) : null}

      {/* 桌面端侧栏 */}
      <div className="mx-auto flex w-full max-w-[1180px] gap-0 md:gap-8 md:px-6 md:py-8">
        <aside className="sticky top-8 hidden h-fit w-[190px] shrink-0 md:block">
          <Link href="/" className="mb-7 block px-3">
            <Wordmark />
            <p className="mt-1.5 text-[11px] leading-tight text-fg-subtle">
              看见周期，安排训练，
              <br />
              积累力量。
            </p>
          </Link>
          <nav className="flex flex-col gap-0.5">
            {TABS.map((t) => {
              const active = isActive(pathname, t.href);
              return (
                <Link
                  key={t.href}
                  href={t.href}
                  className={cn(
                    "flex items-center gap-2.5 rounded-[11px] px-3 py-2.5 text-[14px] font-medium transition-colors",
                    active
                      ? "bg-brand-soft text-brand"
                      : "text-fg-muted hover:bg-surface-2 hover:text-fg",
                  )}
                >
                  <t.icon active={active} />
                  {t.label}
                </Link>
              );
            })}
            <Link
              href="/settings"
              className={cn(
                "mt-1 flex items-center gap-2.5 rounded-[11px] px-3 py-2.5 text-[14px] font-medium transition-colors",
                isActive(pathname, "/settings")
                  ? "bg-brand-soft text-brand"
                  : "text-fg-muted hover:bg-surface-2 hover:text-fg",
              )}
            >
              <SettingsIcon active={isActive(pathname, "/settings")} />
              设置
            </Link>
          </nav>
        </aside>

        <main className="min-w-0 flex-1 pb-24 md:pb-0">{children}</main>
      </div>

      {/* 移动端底部导航 */}
      <nav
        className={cn(
          "safe-bottom fixed inset-x-0 bottom-0 z-40 md:hidden",
          "border-t border-line bg-surface/85 backdrop-blur-xl",
        )}
      >
        <div className="mx-auto flex max-w-[520px]">
          {TABS.map((t) => {
            const active = isActive(pathname, t.href);
            return (
              <Link
                key={t.href}
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex flex-1 flex-col items-center gap-1 py-2 transition-colors",
                  active ? "text-brand" : "text-fg-subtle",
                )}
              >
                <t.icon active={active} />
                <span className="text-[10.5px] font-medium leading-none">
                  {t.label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname.startsWith(href);
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-baseline gap-2", className)}>
      <span className="text-[21px] font-semibold tracking-[0.02em] text-fg">
        循力
      </span>
      <span className="text-[13px] font-medium tracking-[0.04em] text-brand">
        CycLift
      </span>
    </div>
  );
}

/* ---------------------------------- Icons --------------------------------- */

type IconProps = { active?: boolean };

const S = { width: 21, height: 21, viewBox: "0 0 24 24", fill: "none" } as const;
const stroke = {
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

function TodayIcon({ active }: IconProps) {
  return (
    <svg {...S} aria-hidden>
      <circle cx="12" cy="12" r="8.2" {...stroke} />
      <path d="M12 7.4v4.9l3.2 1.9" {...stroke} />
      {active ? <circle cx="12" cy="12" r="8.2" fill="currentColor" opacity="0.1" /> : null}
    </svg>
  );
}

function CalendarIcon({ active }: IconProps) {
  return (
    <svg {...S} aria-hidden>
      <rect x="3.6" y="5.2" width="16.8" height="15.2" rx="3" {...stroke} />
      <path d="M3.6 10h16.8M8.4 3.4v3.4M15.6 3.4v3.4" {...stroke} />
      {active ? (
        <>
          <circle cx="8.4" cy="14" r="1.35" fill="currentColor" />
          <circle cx="15.6" cy="17" r="1.35" fill="currentColor" />
        </>
      ) : null}
    </svg>
  );
}

function LogIcon({ active }: IconProps) {
  return (
    <svg {...S} aria-hidden>
      <path d="M6.6 4.2h10.8a1.8 1.8 0 0 1 1.8 1.8v13.8l-3.6-2.4-3.6 2.4-3.6-2.4-3.6 2.4V6a1.8 1.8 0 0 1 1.8-1.8Z" {...stroke} />
      <path d="M9 9h6M9 12.6h4" {...stroke} />
      {active ? <circle cx="12" cy="12" r="9" fill="currentColor" opacity="0.07" /> : null}
    </svg>
  );
}

function InsightsIcon({ active }: IconProps) {
  return (
    <svg {...S} aria-hidden>
      <path d="M4 19.2h16" {...stroke} />
      <path d="M7.2 19.2v-5.4M12 19.2V7.8M16.8 19.2v-8.4" {...stroke} />
      {active ? (
        <path d="M5.4 10.2 9.6 6l3 2.7L18.6 4" {...stroke} opacity="0.45" />
      ) : null}
    </svg>
  );
}

function SettingsIcon({ active }: IconProps) {
  return (
    <svg {...S} aria-hidden>
      <circle cx="12" cy="12" r="2.9" {...stroke} />
      <path
        d="M12 3.6v2M12 18.4v2M20.4 12h-2M5.6 12h-2M17.9 6.1l-1.4 1.4M7.5 16.5l-1.4 1.4M17.9 17.9l-1.4-1.4M7.5 7.5 6.1 6.1"
        {...stroke}
      />
      {active ? <circle cx="12" cy="12" r="2.9" fill="currentColor" opacity="0.2" /> : null}
    </svg>
  );
}
