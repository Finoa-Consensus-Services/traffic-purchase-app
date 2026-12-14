import type { Metadata } from "next";
import { SiteFrame } from "@/components/site/SiteFrame";

export const metadata: Metadata = { title: "Imprint" };

export default function ImprintPage() {
  return (
    <SiteFrame>
      <main id="main" className="hero-rise mx-auto grid w-[min(44rem,calc(100%-2rem))] gap-6 py-12 md:py-16">
        <div>
          <p className="font-mono text-xs font-semibold tracking-[0.16em] text-accent-light uppercase">
            Legal
          </p>
          <h1 className="mt-3 text-[clamp(2.2rem,4vw,3.2rem)] leading-tight font-bold tracking-tight text-primary">
            Imprint
          </h1>
        </div>
        <div className="grid gap-5 rounded-xl border border-white/[0.09] bg-surface p-6 text-sm leading-relaxed text-ink-muted panel-shadow md:p-8">
          <p>
            The app prepares a traffic purchase for you to sign in your own wallet.
            It does not hold CC, keys, or signatures, and it does not take a card payment.
          </p>
        </div>
      </main>
    </SiteFrame>
  );
}
