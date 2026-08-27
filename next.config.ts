import type { NextConfig } from "next";

// GitHub Pages 的项目站点位于 /cyclift 下；独立域名仍从根路径部署。
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  // 全部页面都是客户端渲染、数据在 localStorage，没有服务端逻辑，
  // 所以直接导出成静态文件交给 Caddy 托管，省掉一个常驻 Node 进程。
  output: "export",

  // 静态托管下没有 Next 的图片优化服务
  images: { unoptimized: true },

  basePath,

  // 导出成 /calendar/index.html 这种形式，Caddy 不用额外配 rewrite
  trailingSlash: true,
};

export default nextConfig;
