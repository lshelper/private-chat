import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

const CHAT_DEV_PROXY_TARGET = process.env.CHAT_DEV_PROXY_TARGET || "https://chat.capitalist.net";

export default function nextConfig(phase: string): NextConfig {
  const isDev = phase === PHASE_DEVELOPMENT_SERVER;

  return {
    output: "export",
    turbopack: {
      root: __dirname,
    },
    ...(isDev
      ? {
          async rewrites() {
            return [
              {
                source: "/room",
                destination: `${CHAT_DEV_PROXY_TARGET.replace(/\/$/, "")}/room`,
              },
            ];
          },
        }
      : {}),
  };
}
