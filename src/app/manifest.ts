import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const path = (value: string) => `${basePath}${value}`;

  return {
    name: "循力 CycLift",
    short_name: "循力",
    description:
      "看见周期，安排训练，积累力量。三分化力量训练、有氧与生理周期管理。",
    start_url: path("/"),
    scope: path("/"),
    display: "standalone",
    orientation: "portrait",
    background_color: "#0b0c0e",
    theme_color: "#0b0c0e",
    lang: "zh-CN",
    categories: ["health", "fitness", "lifestyle"],
    icons: [
      {
        src: path("/icon.svg"),
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: path("/icon-maskable.svg"),
        sizes: "any",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      { name: "今日训练", url: path("/"), description: "看今天该练什么" },
      {
        name: "训练日历",
        url: path("/calendar/"),
        description: "周期与训练排期",
      },
      {
        name: "记录训练",
        url: path("/log/"),
        description: "快速记录一次训练",
      },
    ],
  };
}
