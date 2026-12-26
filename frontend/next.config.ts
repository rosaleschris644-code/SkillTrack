import type { NextConfig } from "next";

const appUrlHostname = (() => {
  try {
    return process.env.APP_URL ? new URL(process.env.APP_URL).hostname : null;
  } catch {
    return null;
  }
})();

const nextConfig: NextConfig = {
  output: "standalone",
  allowedDevOrigins: [
    "*.run.app",
    "**.run.app",
    ...(appUrlHostname ? [appUrlHostname] : []),
  ],
};

export default nextConfig;
