"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { ANALYTICS_ENDPOINT, trackAnalyticsEvent } from "@/lib/analytics";
import { useStore } from "@/lib/store";

export function AnalyticsTracker() {
  const pathname = usePathname();
  const { data, ready } = useStore();
  const lastPath = useRef<string | null>(null);

  useEffect(() => {
    if (
      !ANALYTICS_ENDPOINT ||
      !ready ||
      !data.analyticsEnabled ||
      pathname.startsWith("/admin") ||
      lastPath.current === pathname
    ) {
      return;
    }
    lastPath.current = pathname;
    trackAnalyticsEvent("page_view", pathname);
  }, [data.analyticsEnabled, pathname, ready]);

  return null;
}
