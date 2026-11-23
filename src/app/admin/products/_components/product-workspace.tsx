import { randomUUID } from "node:crypto";
import { ArrowRight, Check, Eye, ImageOff } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Scale } from "@/components/ui/scale";
import { cn } from "@/lib/utils";
import { roleHasPermission } from "@/modules/auth/permissions";
import type { Principal } from "@/modules/auth/principal";
import { archiveProductAction } from "../../actions";
import { AdminShell, productTitle } from "../../_components/shell";
import { bdt } from "../../orders/_components/labels";
import { nextStep, publishProgress, SECTIONS, sectionHref, type SectionKey, sectionState, type Workspace } from "../_lib/workspace";
import { ProductMenu } from "./product-menu";

const STATUS = { draft: { tone: "warning", label: "Draft", note: "Not shown to customers" }, published: { tone: "success", label: "Published", note: "In the shop" }, archived: { tone: "neutral", label: "Archived", note: "In your records only" } } as const;


/**
 * The product workspace: one frame around every section of one product. A header that says what the product is and how
 * far it is from the shop (sticky on a desktop), the sections as real pages in working order (a vertical rail on a
 * desktop, a scrolling strip on a phone) each with its own state, and the section's work beside them.
 */
export function ProductWorkspace({ w, section, principal, notice, children }: { w: Workspace; section: SectionKey; principal: Principal; notice?: string; children: React.ReactNode }) {
  const { product } = w;
  const { title, lang } = productTitle(product);
  const status = STATUS[product.status];
  const progress = publishProgress(w);
  const next = nextStep(w);
  const canWrite = roleHasPermission(principal.role, "catalog:write");
  const preview = roleHasPermission(principal.role, "storefront:preview");
  const cover = product.media[0];
  const active = product.variants.filter((v) => v.status === "active");
  const prices = active.map((v) => v.pricePaisa);
  const priceText = prices.length ? (Math.min(...prices) === Math.max(...prices) ? bdt(prices[0]) : `${bdt(Math.min(...prices))} – ${bdt(Math.max(...prices))}`) : "No price yet";
  const sectionLabel = SECTIONS.find((s) => s.key === section)!.label;
  const states = Object.fromEntries(SECTIONS.map((s) => [s.key, sectionState(s.key, w)]));
  const shopHref = product.status === "published" ? `/en/products/${product.slug}` : null;

  return (
    <AdminShell title={section === "overview" ? title : sectionLabel} titleLang={section === "overview" ? lang : undefined} design="new" header={false} notice={notice} current="products" breadcrumbs={section === "overview" ? [{ href: "/admin", label: "Products" }] : [{ href: "/admin", label: "Products" }, { href: `/admin/products/${product.id}`, label: title, lang }]}>
      <div className="-mx-4 -mt-5 lg:-mx-8 lg:-mt-7">
        {/* The product's header: what it is, whether customers see it, how far it is from the shop, and the next action. */}
        <header className="border-b bg-card px-4 py-4 lg:sticky lg:top-14 lg:z-10 lg:px-8" data-testid="product-header">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <Link href={sectionHref(product.id, "photos")} className="relative block size-14 shrink-0 overflow-hidden rounded-lg border bg-muted lg:size-16" aria-label={cover ? "Photos" : "Add photos"}>
              {cover ? (
                // Private photos come from the Owner-only media route; Next.js image optimisation would fetch them without the session.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/admin/media/${cover.id}?w=320`} alt="" className="size-full object-cover" />
              ) : (
                <span className="flex size-full items-center justify-center text-muted-foreground">
                  <ImageOff aria-hidden="true" className="size-5" />
                </span>
              )}
            </Link>
            <div className="min-w-0 flex-1 basis-64">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h1 lang={lang} className="text-xl leading-tight font-semibold tracking-[-0.015em] text-balance lg:text-[1.375rem]">
                  {title}
                </h1>
                <span className="flex items-center gap-2" data-testid="product-status">
                  <Badge tone={status.tone} dot>
                    {status.label}
                  </Badge>
                  <span className="text-[0.8125rem] text-muted-foreground">{status.note}</span>
                </span>
              </div>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[0.8125rem] text-muted-foreground">
                {product.nameBn && product.nameEn ? <span lang="bn">{product.nameBn}</span> : null}
                <span className="tabular-nums">{priceText}</span>
                <span>
                  {active.length} {active.length === 1 ? "variant" : "variants"}
                </span>
              </p>
            </div>
            {product.status === "draft" ? (
              <div className="w-full min-w-48 sm:w-56" data-testid="publish-progress">
                <p className="flex items-baseline justify-between text-[0.8125rem]">
                  <span className="font-semibold">Ready to publish</span>
                  <span className="text-muted-foreground tabular-nums">
                    {progress.done} of {progress.total}
                  </span>
                </p>
                <Scale done={progress.done} total={progress.total} className="mt-1.5" />
              </div>
            ) : null}
            <div className="flex items-center gap-2">
              {preview ? (
                <Button asChild variant="outline">
                  <Link href={`/admin/storefront-preview/en/products/${product.slug}`}>
                    <Eye aria-hidden="true" />
                    <span className="max-sm:sr-only">Preview</span>
                  </Link>
                </Button>
              ) : null}
              {next && canWrite && next.key !== section ? (
                <Button asChild>
                  <Link href={sectionHref(product.id, next.key)}>
                    {next.key === "publish" ? "Review and publish" : `Next: ${SECTIONS.find((s) => s.key === next.key)!.label}`}
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
              ) : null}
              <ProductMenu productId={product.id} shopHref={shopHref} archive={product.status === "draft" && canWrite ? { action: archiveProductAction, idempotencyKey: randomUUID() } : null} />
            </div>
          </div>
        </header>

        <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] xl:grid-cols-[16.5rem_minmax(0,1fr)]">
          <SectionNav productId={product.id} section={section} states={states} />
          <div className="min-w-0 px-4 pt-5 lg:px-8 lg:pt-7">{children}</div>
        </div>
      </div>
    </AdminShell>
  );
}

/**
 * The sections as a growth chart: a measured line down the side with a mark at each section, filled in amber once the
 * section is complete. On a phone, the same sections as a strip under the header.
 */
function SectionNav({ productId, section, states }: { productId: string; section: SectionKey; states: Record<string, ReturnType<typeof sectionState>> }) {
  const note = (key: SectionKey) => {
    const s = states[key];
    if (s.state === "done") return key === "publish" ? "Reviewed" : "Complete";
    if (s.state === "todo") return key === "publish" ? "Not reviewed" : `${s.missing} needed`;
    if (s.state === "optional") return "Optional left";
    return null;
  };
  return (
    <nav aria-label="Product sections" className="border-b bg-background lg:border-r lg:border-b-0 lg:bg-transparent">
      <ol className="flex gap-1 overflow-x-auto px-4 py-2 [scrollbar-width:none] max-lg:[mask-image:linear-gradient(to_right,black_85%,transparent)] lg:sticky lg:top-40 lg:flex-col lg:gap-0 lg:overflow-visible lg:px-0 lg:py-6">
        {SECTIONS.map((s) => {
          const st = states[s.key];
          const current = s.key === section;
          return (
            <li key={s.key} className="relative shrink-0 lg:pl-8" data-state={st.state}>
              {/* The rail: one line, a mark at each section; the marks carry the state (desktop). */}
              <span aria-hidden="true" className="absolute top-0 bottom-0 left-[1.0625rem] hidden w-px bg-[#d9d3ca] lg:block" />
              <span
                aria-hidden="true"
                className={cn(
                  "absolute top-1/2 left-[0.6875rem] hidden size-3.5 -translate-y-1/2 items-center justify-center rounded-full border-2 bg-background lg:flex",
                  st.state === "done" ? "border-tape bg-tape text-white" : st.state === "todo" ? "border-tape-strong" : "border-[#cfc7bc]",
                  current && "ring-4 ring-tape/20",
                )}
              >
                {st.state === "done" ? <Check className="size-2.5" strokeWidth={3.5} /> : null}
              </span>
              <Link
                href={sectionHref(productId, s.key)}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium whitespace-nowrap text-muted-foreground no-underline transition-colors duration-150 hover:bg-accent hover:text-foreground lg:mr-4 lg:h-auto lg:flex-col lg:items-start lg:gap-0 lg:py-2.5",
                  current && "bg-card font-semibold text-foreground shadow-panel ring-1 ring-border lg:bg-card",
                )}
              >
                <span className={cn("size-1.5 shrink-0 rounded-full lg:hidden", st.state === "done" ? "bg-tape" : st.state === "todo" ? "bg-tape-strong ring-2 ring-tape/25" : "bg-[#cfc7bc]", st.state === "none" && "hidden")} aria-hidden="true" />
                <span>{s.label}</span>
                {note(s.key) ? (
                  <span className={cn("text-xs font-normal max-lg:sr-only", st.state === "todo" ? "text-[#7a4a17]" : "text-muted-foreground")}>
                    <span className="lg:hidden">, </span>
                    {note(s.key)}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
