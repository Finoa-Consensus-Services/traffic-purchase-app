import assert from "node:assert/strict";
import test from "node:test";
import { parseExternalPartyTransferPricing } from "./external-party-transfer-pricing";

test("reads traffic pricing from the disclosed ExternalPartyConfigState", () => {
  const pricing = parseExternalPartyTransferPricing({
    choiceContext: {
      disclosedContracts: [
        {
          templateId:
            "pkg:Splice.ExternalPartyConfigState:ExternalPartyConfigState",
          contractId: "00external-config",
          debugPayload: {
            amuletPrice: "0.0738",
            trafficPrice: "60.0",
            minTrafficTopupAmount: "200000",
            targetArchiveAfter: "2026-12-01T10:00:00Z",
          },
        },
      ],
    },
  });

  assert.deepEqual(pricing, {
    snapshotId: "00external-config",
    targetArchiveAfter: "2026-12-01T10:00:00Z",
    rates: {
      amuletPriceUsd: 0.0738,
      extraTrafficPriceUsdPerMb: 60,
      minTopupBytes: 200_000,
    },
  });
});

test("does not substitute OpenMiningRound pricing", () => {
  assert.equal(
    parseExternalPartyTransferPricing({
      choiceContext: {
        disclosedContracts: [
          {
            templateId: "pkg:Splice.Round:OpenMiningRound",
            contractId: "00round",
            debugPayload: { amuletPrice: "0.07453", trafficPrice: "60" },
          },
        ],
      },
    }),
    null,
  );
});
