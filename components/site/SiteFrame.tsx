import { headers } from "next/headers";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { purchaseAppHref } from "@/lib/app-host";

export async function SiteFrame({ children }: { children: React.ReactNode }) {
  const headerList = await headers();
  const appHref = purchaseAppHref(headerList.get("x-forwarded-host") ?? headerList.get("host"));
  return (
    <div className="flex min-h-[calc(100dvh-var(--banner-h,0px))] flex-col bg-canvas text-ink">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-[calc(var(--banner-h,0px)+1rem)] focus:left-4 focus:z-50 focus:rounded-full focus:bg-accent focus:px-4 focus:py-3 focus:font-bold focus:text-accent-ink"
      >
        Skip to content
      </a>
      <SiteHeader appHref={appHref} />
      <div className="flex-1">{children}</div>
      <SiteFooter />
    </div>
  );
}
