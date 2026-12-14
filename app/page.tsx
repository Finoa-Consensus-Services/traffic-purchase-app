import { headers } from "next/headers";
import { Assembly } from "@/components/buy/Assembly";
import { BuyRoot } from "@/components/buy/BuyRoot";
import { SiteFrame } from "@/components/site/SiteFrame";
import { isAppHost, purchaseAppHref } from "@/lib/app-host";

export default async function HomePage() {
  const headerList = await headers();
  const host = headerList.get("x-forwarded-host") ?? headerList.get("host");
  if (isAppHost(host)) {
    return (
      <div className="app-wash px-4 py-6">
        <BuyRoot />
      </div>
    );
  }
  const appHref = purchaseAppHref(host);
  return (
    <SiteFrame>
      <div className="relative overflow-hidden border-b border-line bg-primary-deep text-ink">
        <div className="hero-wash" aria-hidden="true" />
        <main id="main" className="relative">
          <div className="mx-auto grid w-[min(68rem,calc(100%-2rem))] items-center gap-10 pt-24 pb-16 md:grid-cols-[1.05fr_0.95fr] md:pt-28 md:pb-20">
            <div className="max-w-xl">
              <p className="font-mono text-xs font-semibold tracking-[0.16em] text-accent uppercase">
                From your own wallet
              </p>
              <h1 className="mt-5 max-w-[11ch] text-[clamp(3rem,7vw,5.4rem)] leading-[0.98] font-bold tracking-tight text-ink">
                Buy traffic for a validator.
              </h1>
              <p className="mt-6 max-w-md text-lg font-normal text-hero-muted">
                Connect, choose a validator, and confirm.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <a
                  href={appHref}
                  className="inline-flex h-12 items-center rounded-full bg-accent px-6 text-sm font-bold tracking-tight text-accent-ink no-underline transition-colors hover:bg-accent-strong"
                >
                  Open app
                </a>
                <a
                  href="#how"
                  className="inline-flex h-12 items-center rounded-full border border-white/20 bg-white/[0.03] px-6 text-sm font-bold tracking-tight text-ink no-underline transition-colors hover:border-accent/60 hover:text-accent"
                >
                  How it works
                </a>
              </div>
            </div>
            <Assembly mode="demo" frame="hero" />
          </div>
        </main>
      </div>
      <section id="how" className="bg-canvas py-16 md:py-20">
        <div className="mx-auto w-[min(68rem,calc(100%-2rem))]">
          <p className="font-mono text-xs font-semibold tracking-[0.16em] text-accent uppercase">
            How it works
          </p>
          <h2 className="mt-3 text-[clamp(2rem,4vw,3rem)] leading-tight font-bold tracking-tight text-primary">
            Three steps.
          </h2>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {[
              ["01", "Connect", "Connect your wallet."],
              ["02", "Choose", "Pick the validator and the traffic you want to buy."],
              ["03", "Confirm", "Confirm the purchase. CC spent on traffic does not come back."],
            ].map(([index, title, body]) => (
              <article
                key={index}
                className="rounded-lg border border-white/10 bg-surface p-6 bar-shadow transition-colors hover:border-accent/35"
              >
                <p className="font-mono text-xs font-semibold tracking-[0.14em] text-accent uppercase">
                  {index}
                </p>
                <h3 className="mt-4 text-xl font-bold tracking-tight text-primary">{title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-ink-muted">{body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
    </SiteFrame>
  );
}
