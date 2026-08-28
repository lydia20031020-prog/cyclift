export type AnalyticsEventType =
  | "page_view"
  | "onboarding_completed"
  | "workout_logged"
  | "readiness_saved"
  | "schedule_generated"
  | "backup_exported"
  | "backup_imported";

const VISITOR_KEY = "cyclift.analytics.visitor.v1";
const SESSION_KEY = "cyclift.analytics.session.v1";
let memoryVisitorId: string | null = null;
let memorySessionId: string | null = null;

// GitHub Pages 没有同源统计服务；独立域名构建时使用根路径 API。
export const ANALYTICS_ENDPOINT =
  process.env.NEXT_PUBLIC_ANALYTICS_ENDPOINT ??
  (process.env.NEXT_PUBLIC_BASE_PATH ? "" : "/api/analytics/events");

function randomId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

function storedId(storage: Storage, key: string, fallback: "visitor" | "session"): string {
  try {
    const current = storage.getItem(key);
    if (current) return current;
    const next = randomId();
    storage.setItem(key, next);
    return next;
  } catch {
    if (fallback === "visitor") {
      memoryVisitorId ??= randomId();
      return memoryVisitorId;
    }
    memorySessionId ??= randomId();
    return memorySessionId;
  }
}

function sourceHost(): string {
  if (!document.referrer) return "direct";
  try {
    const host = new URL(document.referrer).hostname.toLowerCase();
    return host === window.location.hostname.toLowerCase() ? "internal" : host;
  } catch {
    return "direct";
  }
}

function deviceType(): "mobile" | "tablet" | "desktop" {
  const width = Math.min(window.screen.width, window.screen.height);
  if (width < 600) return "mobile";
  if (width < 1024) return "tablet";
  return "desktop";
}

export function trackAnalyticsEvent(
  eventType: AnalyticsEventType,
  path?: string,
): void {
  if (!ANALYTICS_ENDPOINT || typeof window === "undefined") return;

  const payload = {
    eventId: randomId(),
    eventType,
    visitorId: storedId(window.localStorage, VISITOR_KEY, "visitor"),
    sessionId: storedId(window.sessionStorage, SESSION_KEY, "session"),
    path: (path ?? window.location.pathname).slice(0, 200),
    source: sourceHost(),
    device: deviceType(),
    language: (navigator.language || "unknown").split("-").slice(0, 2).join("-").slice(0, 20),
  };

  void fetch(ANALYTICS_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    keepalive: true,
    credentials: "same-origin",
  }).catch(() => {
    // 统计失败不能影响训练记录与主流程。
  });
}

export function clearAnalyticsIdentity(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(VISITOR_KEY);
    window.sessionStorage.removeItem(SESSION_KEY);
    memoryVisitorId = null;
    memorySessionId = null;
  } catch {
    // 存储不可用时本来也没有持久匿名标识。
  }
}
