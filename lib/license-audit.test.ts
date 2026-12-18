import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

type LockPackage = {
  version?: string;
  resolved?: string;
  license?: string;
  link?: boolean;
};

type PackageLock = {
  packages: Record<string, LockPackage>;
};

test("v1.0 dependency lockfile contains no WalletConnect or Reown packages from npm", () => {
  const lockPath = resolve(process.cwd(), "package-lock.json");
  const lock = JSON.parse(readFileSync(lockPath, "utf8")) as PackageLock;

  const offenders: string[] = [];
  for (const [pkgPath, entry] of Object.entries(lock.packages)) {
    if (!pkgPath) continue;
    const resolved = entry.resolved ?? "";
    const license = entry.license ?? "";

    if (
      resolved.startsWith("http") &&
      /(?:^|\/)(?:@walletconnect|@reown|@partylayer\/adapter-walletconnect)(?:\/|$|-)/i.test(
        `${pkgPath} ${resolved}`,
      )
    ) {
      offenders.push(`remote WalletConnect/Reown package: ${pkgPath} -> ${resolved}`);
    }

    if (/SEE LICENSE|WalletConnect Community License/i.test(license)) {
      offenders.push(`restricted license (${license}): ${pkgPath}`);
    }
  }

  assert.deepEqual(offenders, []);
});
