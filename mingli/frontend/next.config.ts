import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // standalone：产出最小运行时（.next/standalone），适配小内存服务器部署
  output: "standalone",
  experimental: {
    // AI 深读/合婚经云端模型实测 90–250s，慢时更久；rewrites 代理默认约 30s 超时会直接返回 500
    proxyTimeout: 600_000,
  },
  async rewrites() {
    // 同源代理：浏览器只访问 Next（:3000），/api 转发到 FastAPI（:8000）
    // Cookie 天然同源，开发与部署都绕开 CORS
    const backend = process.env.BACKEND_URL || "http://127.0.0.1:8000";
    return [{ source: "/api/:path*", destination: `${backend}/api/:path*` }];
  },
};

export default nextConfig;
