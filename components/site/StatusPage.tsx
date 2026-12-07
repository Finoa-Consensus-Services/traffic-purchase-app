import { SiteFrame } from "@/components/site/SiteFrame";

export function StatusPage({
  code,
  title,
  children,
  actions,
}: {
  code?: string;
  title: string;
  children?: React.ReactNode;
  actions: React.ReactNode;
}) {
  return (
    <SiteFrame>
      <main id="main" className="mx-auto grid w-[min(40rem,calc(100%-2rem))] gap-6 py-12">
        {code ? <p className="font-mono text-sm font-medium tracking-tight text-accent">{code}</p> : null}
        <h1 className="text-[clamp(2.2rem,4vw,3.2rem)] leading-tight font-bold tracking-tight text-primary">
          {title}
        </h1>
        {children ? <div className="grid gap-5 text-ink">{children}</div> : null}
        <div className="flex flex-wrap items-center gap-3">{actions}</div>
      </main>
    </SiteFrame>
  );
}
