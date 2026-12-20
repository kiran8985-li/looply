import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  typedRoutes: false,
  // Development only: the end-to-end tests drive the dev server over 127.0.0.1.
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  // The dev-tools badge is fixed to the bottom-left corner, where on a phone-sized viewport it
  // covers the button at the end of a long form. Hidden while Playwright drives the app; the
  // badge is still there for ordinary `pnpm dev`.
  ...(process.env.PLAYWRIGHT === "1" ? { devIndicators: false as const } : {}),
};

export default nextConfig;
