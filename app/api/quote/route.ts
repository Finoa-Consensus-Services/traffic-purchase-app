import { NextResponse } from "next/server";
import { fixtureQuote, uiFixturesEnabled } from "@/lib/server/ui-fixtures";
import { bearerFrom, isScanProxy, scanBaseUrl } from "@/lib/scan";
import { fetchPricingSnapshot } from "@/lib/purchase/fetch-external-party-config";
import { loadPublicPurchaseInputs } from "@/lib/purchase/public-purchase-inputs";
import { probeTransferFactory } from "@/lib/purchase/resolve-purchase-path";
import {
  pickTrafficReceiverPartyId,
  probeTrafficPurchaseReceiver,
} from "@/lib/purchase/traffic-receiver";
import {
  MAX_IDENTIFIER_LENGTH,
  scanErrorResponse,
} from "@/lib/server/api-route";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (uiFixturesEnabled()) {
    return NextResponse.json(fixtureQuote());
  }
  const token = bearerFrom(request);
  try {
    let snapshot = await fetchPricingSnapshot(token);
    const receiver = probeTrafficPurchaseReceiver();
    const senderPartyId =
      new URL(request.url).searchParams.get("senderPartyId")?.trim() || null;
    if (senderPartyId && senderPartyId.length > MAX_IDENTIFIER_LENGTH) {
      return NextResponse.json(
        {
          ok: false,
          error: `senderPartyId must be ${MAX_IDENTIFIER_LENGTH} characters or fewer.`,
          proxy: isScanProxy(),
        },
        { status: 400 },
      );
    }
    if (senderPartyId) {
      const receiverPartyId = pickTrafficReceiverPartyId();
      const inputs = await loadPublicPurchaseInputs();
      const probe = await probeTransferFactory({
        receiverPartyId,
        synchronizerId: inputs.synchronizerId,
        migrationId: inputs.migrationId,
        instrumentAdmin: inputs.dsoPartyId,
        probeSenderPartyId: senderPartyId,
        includePricing: true,
      });
      if (!probe.ok) {
        throw new Error(probe.error);
      }
      if (!probe.pricing) {
        throw new Error(
          "Transfer factory did not disclose ExternalPartyConfigState pricing.",
        );
      }
      snapshot = {
        ...snapshot,
        quoteSource: "external-party-config",
        snapshotId: probe.pricing.snapshotId,
        quotedAt: new Date().toISOString(),
        fees: {
          ...snapshot.fees,
          extraTrafficPriceUsdPerMb:
            probe.pricing.rates.extraTrafficPriceUsdPerMb,
          minTopupBytes: probe.pricing.rates.minTopupBytes,
        },
        rates: probe.pricing.rates,
      };
    }
    return NextResponse.json({
      ok: true,
      scanBaseUrl: scanBaseUrl(),
      proxy: isScanProxy(),
      fees: snapshot.fees,
      round: snapshot.round,
      domainIds: snapshot.domainIds,
      defaultDomainId: snapshot.defaultDomainId,
      quoteSource: snapshot.quoteSource,
      snapshotId: snapshot.snapshotId,
      quotedAt: snapshot.quotedAt,
      validUntil: snapshot.round?.validUntil ?? null,
      rates: snapshot.rates,
      receiver,
    });
  } catch (error) {
    return scanErrorResponse(error, "Quote failed", { includeProxy: true });
  }
}
