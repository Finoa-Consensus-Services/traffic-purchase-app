import { headers } from "next/headers";
import { Assembly } from "@/components/buy/Assembly";
import { BuyRoot } from "@/components/buy/BuyRoot";
import { SiteFrame } from "@/components/site/SiteFrame";
import { isAppHost, purchaseAppHref } from "@/lib/app-host";

const STEPS = [
  {
    index: "01",
    title: "Connect",
    body: "Connect your wallet directly via CIP-0103. Keys and funds never leave your control.",
    icon: (
      <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
        <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
      </svg>
    ),
  },
  {
    index: "02",
    title: "Choose",
    body: "Pick the validator and the traffic you want to buy, sized in bytes, USD, or CC.",
    icon: (
      <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="4" width="18" height="6" rx="2" />
        <rect x="3" y="14" width="18" height="6" rx="2" />
        <circle cx="7.5" cy="7" r="1" fill="currentColor" stroke="none" />
        <circle cx="7.5" cy="17" r="1" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    index: "03",
    title: "Confirm",
    body: "Confirm the purchase in your wallet. CC spent on traffic does not come back.",
    icon: (
      <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    ),
  },
] as const;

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
      <div className="relative overflow-hidden border-b border-white/[0.08] bg-primary-deep text-ink">
        <div className="hero-wash" aria-hidden="true" />
        <main id="main" className="relative">
          <div className="mx-auto grid w-[min(68rem,calc(100%-2rem))] items-center gap-10 pt-24 pb-16 md:grid-cols-[1.02fr_0.98fr] md:pt-28 md:pb-20">
            <div className="max-w-xl">
              <p className="hero-rise inline-flex items-center gap-2 rounded-full border border-accent/25 bg-accent-soft px-3.5 py-1 font-mono text-[0.72rem] font-semibold tracking-[0.14em] text-accent-light uppercase">
                <span className="status-breathe size-1.5 rounded-full bg-accent-light" aria-hidden="true" />
                From your own wallet
              </p>
              <h1 className="hero-rise-delay-1 mt-6 max-w-[11ch] text-[clamp(3rem,6.8vw,5.2rem)] leading-[0.98] font-bold tracking-tight text-primary">
                Buy traffic for a validator.
              </h1>
              <p className="hero-rise-delay-2 mt-6 max-w-md text-lg font-normal leading-relaxed text-hero-muted">
                Connect, choose a validator, and confirm.
              </p>
              <div className="hero-rise-delay-3 mt-8 flex flex-wrap gap-3">
                <a
                  href={appHref}
                  className="group inline-flex h-12 items-center gap-2 rounded-full bg-accent px-6 text-sm font-semibold tracking-tight text-accent-ink no-underline btn-primary-shadow transition-all duration-150 hover:bg-accent-strong active:scale-[0.98]"
                >
                  <span>Open app</span>
                  <span aria-hidden="true" className="transition-transform duration-150 group-hover:translate-x-0.5">→</span>
                </a>
                <a
                  href="#how"
                  className="inline-flex h-12 items-center rounded-full border border-white/14 bg-white/[0.03] px-6 text-sm font-semibold tracking-tight text-ink no-underline transition-all duration-150 hover:border-white/28 hover:bg-white/[0.07] active:scale-[0.98]"
                >
                  How it works
                </a>
              </div>
            </div>
            <div className="hero-rise-visual">
              <Assembly mode="demo" frame="hero" />
            </div>
          </div>
        </main>
      </div>
      <section id="how" className="bg-canvas py-16 md:py-22">
        <div className="mx-auto w-[min(68rem,calc(100%-2rem))]">
          <p className="font-mono text-xs font-semibold tracking-[0.16em] text-accent-light uppercase">
            How it works
          </p>
          <h2 className="mt-3 text-[clamp(2rem,4vw,3rem)] leading-tight font-bold tracking-tight text-primary">
            Three steps.
          </h2>
          <div className="mt-9 grid gap-5 md:grid-cols-3">
            {STEPS.map(({ index, title, body, icon }) => (
              <article
                key={index}
                className="group relative overflow-hidden rounded-lg border border-white/[0.08] bg-surface p-6 bar-shadow transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/40 hover:bg-surface-elevated/70"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent-light/40 to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100"
                />
                <div className="flex items-center justify-between gap-3">
                  <p className="font-mono text-xs font-semibold tracking-[0.14em] text-accent-light uppercase">
                    {index}
                  </p>
                  <span className="inline-flex size-8 items-center justify-center rounded-full border border-white/[0.09] bg-surface-sunken text-ink-muted transition-colors duration-200 group-hover:border-accent/35 group-hover:text-accent-light">
                    {icon}
                  </span>
                </div>
                <h3 className="mt-5 text-xl font-bold tracking-tight text-primary">{title}</h3>
                <p className="mt-2.5 text-sm leading-relaxed text-ink-muted">{body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
    </SiteFrame>
  );
}
