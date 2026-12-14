"use client";

import { formatBytes, formatCc } from "@/lib/amount-format";

type AnimatedCcProps = {
  value: number;
  /** Bumps when a new token price replaces this amount. Typing does not bump it. */
  refreshKey: number;
};

export const AnimatedCc = ({ value, refreshKey }: AnimatedCcProps) => (
  <span
    key={refreshKey}
    data-cc-refresh={refreshKey > 0 ? "1" : undefined}
    className={refreshKey > 0 ? "cc-reveal inline-block" : "inline-block"}
  >
    {formatCc(value)}
  </span>
);

export const AnimatedBytes = ({
  value,
  confirmed,
  reveal,
}: {
  value: number;
  confirmed: boolean;
  reveal: number;
}) => (
  <span
    key={reveal}
    className={confirmed ? "cc-reveal inline-block" : "cc-pending inline-block"}
    aria-busy={confirmed ? undefined : true}
  >
    {formatBytes(value)}
  </span>
);
