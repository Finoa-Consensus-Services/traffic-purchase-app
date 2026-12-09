import { headers } from "next/headers";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { purchaseAppHref } from "@/lib/app-host";

export async function SiteFrame({ children }: { children: React.ReactNode }) {
  const headerList = await headers();
  const appHref = purchaseAppHref(headerList.get("x-forwarded-host") ?? headerList.get("host"));
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-[calc(var(--banner-h,0px)+1rem)] focus:left-4 focus:z-50 focus:rounded-full focus:bg-surface focus:px-4 focus:py-3"
      >
        Skip to content
      </a>
      <SiteHeader appHref={appHref} />
      {children}
      <SiteFooter />
    </>
  );
}
