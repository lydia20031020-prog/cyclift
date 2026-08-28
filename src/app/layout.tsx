import type { Metadata, Viewport } from "next";
import "./globals.css";
import { StoreProvider } from "@/lib/store";
import { ThemeScript } from "@/components/theme";
import { AppShell } from "@/components/app-shell";
import { AnalyticsTracker } from "@/components/analytics-tracker";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export const metadata: Metadata = {
  title: "循力 CycLift · 看见周期，安排训练，积累力量",
  description:
    "把生理周期、力量训练、有氧和身体状态放在同一条时间线上。三分化排期、今日训练建议、漏练顺延，健康与训练记录留在你的设备上。",
  applicationName: "循力 CycLift",
  manifest: `${basePath}/manifest.webmanifest`,
  appleWebApp: {
    capable: true,
    title: "循力",
    statusBarStyle: "black-translucent",
  },
  formatDetection: { telephone: false, date: false, address: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbfaf9" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0c0e" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className="antialiased">
        <StoreProvider>
          <AnalyticsTracker />
          <AppShell>{children}</AppShell>
        </StoreProvider>
      </body>
    </html>
  );
}
