"use client";

import { useEffect } from "react";
import { useStore } from "@/lib/store";

/**
 * 在 HTML 解析阶段就把 .dark 打上，避免刷新时先闪一下浅色。
 * 这里读的是 store 落盘的同一个 key，只取 theme 字段。
 */
export function ThemeScript() {
  const code = `(function(){try{
    var raw = localStorage.getItem('cyclift.data.v1');
    var theme = raw ? (JSON.parse(raw).theme || 'system') : 'system';
    var dark = theme === 'dark' || (theme === 'system' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) document.documentElement.classList.add('dark');
  }catch(e){}})();`;
  return <script dangerouslySetInnerHTML={{ __html: code }} />;
}

/** 把 store 里的 theme 同步到 <html>，并跟随系统切换。 */
export function useThemeSync() {
  const { data, ready } = useStore();
  const theme = data.theme;

  useEffect(() => {
    if (!ready) return;
    const root = document.documentElement;

    const apply = () => {
      const dark =
        theme === "dark" ||
        (theme === "system" &&
          window.matchMedia("(prefers-color-scheme: dark)").matches);
      root.classList.toggle("dark", dark);
    };

    apply();

    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme, ready]);
}
