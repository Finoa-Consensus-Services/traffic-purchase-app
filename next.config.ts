import type { NextConfig } from "next";
import { LEGAL_DOCUMENT_HEADERS, SECURITY_HEADERS } from "./lib/security-headers";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: "standalone",
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [...SECURITY_HEADERS],
      },
      {
        source: "/documents/:path*",
        headers: [...LEGAL_DOCUMENT_HEADERS],
      },
    ];
  },
  transpilePackages: [
    "@canton-network/dapp-sdk",
    "@canton-network/core-wallet-discovery",
    "@canton-network/core-wallet-dapp-rpc-client",
    "@canton-network/core-wallet-dapp-remote-rpc-client",
  ],
};

export default nextConfig;
