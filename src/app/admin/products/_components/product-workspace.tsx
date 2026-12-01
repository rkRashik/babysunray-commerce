import { randomUUID } from "node:crypto";
import { ArrowLeft, Check, ChevronRight, CircleDashed, Eye, ImageOff, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { roleHasPermission } from "@/modules/auth/permissions";
import type { Principal } from "@/modules/auth/principal";
import { archiveProductAction } from "../../actions";
import { AdminShell, productTitle } from "../../_components/shell";
import { HeaderSave, UnsavedProvider } from "../../_components/unsaved";
import { publishProgress, SECTIONS, sectionHref, type SectionKey, sectionNote, sectionState, type Workspace } from "../_lib/workspace";
import { ProductMenu } from "./product-menu";

const STATUS = { draft: { tone: "neutral", label: "Draft" }, published: { tone: "success", label: "Published" }, archived: { tone: "outline", label: "Archived" } } as const;

/**
 * The product workspace: one frame around every section of one product. A sticky header says what is being edited, whether
 * customers see it and what is not saved; the sections are real pages, listed beside the work on a wide screen. On a smaller
 * screen the overview is that list and each section has a link back to it.
 */
export function ProductWorkspace({ w, section, principal, notice, children }: { w: Workspace; section: SectionKey; principal: Principal; notice?: string; children: React.ReactNode }) {
  const { product } = w;
  const { title, lang } = productTitle(product);
  const status = STATUS[product.status];
  const progress = publishProgress(w);
  const canWrite = roleHasPermission(principal.role, "catalog:write");
  const preview = roleHasPermission(principal.role, "storefront:preview");
  const cover = product.media[0];
  const sectionLabel = SECTIONS.find((s) => s.key === section)!.label;
  const shopHref = product.status === "published" ? `/en/products/${product.slug}` : null;
  const overview = section === "overview";

  return (
    <AdminShell
      title={overview ? title : sectionLabel}
      titleLang={overview ? lang : undefined}
      design="new"
      header={false}
      notice={notice}
      current="products"
      breadcrumbs={overview ? [{ href: "/admin", label: "Products" }] : [{ href: "/admin", label: "Products" }, { href: `/admin/products/${product.id}`, label: title, lang }]}
    >
      <UnsavedProvider>
        <div className="group/ws -mx-4 -mt-5 [--ws-top:3.5rem] lg:-mx-8 lg:-mt-7">
          <header className="sticky top-(--ws-top) z-10 flex flex-wrap items-center gap-x-3.5 gap-y-2 border-b bg-background px-4 py-2.5 lg:px-8 lg:py-3" data-testid="product-header">
            <Button asChild variant="outline" size="icon" className="shrink-0">
              <Link href={overview ? "/admin" : sectionHref(product.id, "overview")} aria-label={overview ? "Back to products" : "Back to the product overview"}>
                <ArrowLeft aria-hidden="true" />
              </Link>
            </Button>
            <span className="hidden size-11 shrink-0 overflow-hidden rounded-lg border bg-muted sm:block">
              {cover ? (
                // Private photos come from the signed-in media route; Next.js image optimisation would fetch them without the session.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/admin/media/${cover.id}?w=320`} alt="" className="size-full object-cover" />
              ) : (
                <span className="flex size-full items-center justify-center text-muted-foreground">
                  <ImageOff aria-hidden="true" className="size-4.5" />
                </span>
              )}
            </span>
            <div className="min-w-0 flex-1 basis-40">
              <h1 lang={lang} className="text-base leading-tight font-semibold break-words lg:text-xl">
                {title}
              </h1>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[0.8125rem] text-muted-foreground">
                <span data-testid="product-status">
                  <Badge tone={status.tone}>{status.label}</Badge>
                </span>
                {product.nameBn && product.nameEn ? (
                  <span lang="bn" className="max-sm:hidden">
                    {product.nameBn}
                  </span>
                ) : null}
                {product.status === "draft" ? (
                  <span className="whitespace-nowrap tabular-nums" data-testid="publish-progress">
                    {progress.done} of {progress.total} ready
                  </span>
                ) : null}
              </p>
            </div>
            <HeaderSave />
            <div className="flex items-center gap-2 max-sm:order-first max-sm:ml-auto max-sm:hidden">
              {preview ? (
                <Button asChild variant="outline">
                  <Link href={`/admin/storefront-preview/en/products/${product.slug}`}>
                    <Eye aria-hidden="true" />
                    Preview
                  </Link>
                </Button>
              ) : null}
              <ProductMenu productId={product.id} shopHref={shopHref} previewHref={null} archive={product.status === "draft" && canWrite ? { action: archiveProductAction, idempotencyKey: randomUUID() } : null} />
            </div>
            {overview ? (
              <div className="sm:hidden">
                <ProductMenu
                  productId={product.id}
                  shopHref={shopHref}
                  previewHref={preview ? `/admin/storefront-preview/en/products/${product.slug}` : null}
                  archive={product.status === "draft" && canWrite ? { action: archiveProductAction, idempotencyKey: randomUUID() } : null}
                />
              </div>
            ) : null}
          </header>

          <div className="px-4 pt-5 lg:px-8 lg:pt-6 min-[1200px]:grid min-[1200px]:grid-cols-[14rem_minmax(0,1fr)] min-[1200px]:gap-7">
            <SectionNav w={w} section={section} canWrite={canWrite} className="hidden min-[1200px]:block" />
            {/* Deep links and focus stop below the two sticky bars. */}
            <div className="min-w-0 max-w-[66rem] space-y-5 [&_:is(input,select,textarea,button,h2,section)]:scroll-mt-44">
              {overview ? (
                <SectionNav w={w} section={section} canWrite={canWrite} className="min-[1200px]:hidden" list />
              ) : (
                <Link href={sectionHref(product.id, "overview")} className="-my-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted-foreground no-underline hover:text-foreground min-[1200px]:hidden">
                  <ArrowLeft aria-hidden="true" className="size-4" />
                  Overview
                </Link>
              )}
              {children}
            </div>
          </div>
        </div>
      </UnsavedProvider>
    </AdminShell>
  );
}

/** The sections a role can open, each with where it stands. Beside the work on a wide screen; as rows (`list`) on the overview of a smaller one. */
function SectionNav({ w, section, canWrite, className, list = false }: { w: Workspace; section: SectionKey; canWrite: boolean; className?: string; list?: boolean }) {
  return (
    <nav aria-label="Product sections" className={cn(list ? "overflow-hidden rounded-xl border bg-card" : "", className)}>
      <ol className={list ? "divide-y" : "sticky top-36 space-y-0.5"}>
        {SECTIONS.filter((s) => (canWrite || !s.writes) && !(list && s.key === "overview")).map((s) => {
          const { state } = sectionState(s.key, w);
          const waiting = s.key === "variants" && w.awaiting.size > 0;
          const current = s.key === section;
          const word = waiting ? "stock awaited" : state === "done" ? "complete" : state === "todo" ? "to do" : state === "optional" ? "optional left" : null;
          return (
            <li key={s.key} data-state={state}>
              <Link
                href={sectionHref(w.product.id, s.key)}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "grid grid-cols-[1.125rem_minmax(0,1fr)_auto] items-center gap-x-2.5 text-foreground no-underline transition-colors duration-150 hover:bg-accent",
                  list ? "min-h-14 px-4 py-2.5" : "rounded-lg px-2.5 py-2",
                  current && "bg-card ring-1 ring-border hover:bg-card",
                )}
              >
                <span aria-hidden="true" className="flex justify-center">
                  {waiting ? (
                    <TriangleAlert className="size-4 text-warning" />
                  ) : state === "done" ? (
                    <Check className="size-4 text-success" strokeWidth={2.25} />
                  ) : state === "none" ? (
                    <span className="size-2 rounded-full bg-primary" />
                  ) : (
                    <CircleDashed className="size-4 text-muted-foreground" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{s.label}</span>
                  {/* These numbers were read before a receipt whose outcome is not known yet. */}
                  <span className={cn("block text-xs text-muted-foreground", s.key === "variants" && "group-has-data-[unconfirmed]/ws:invisible")}>
                    {sectionNote(s.key, w)}
                    {word ? <span className="sr-only">, {word}</span> : null}
                  </span>
                </span>
                {list ? <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" /> : null}
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** A section's heading, its one fact, and its action. */
export function SectionHeading({ title, note, children }: { title: string; note?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">
        <h2 className="text-xl font-semibold tracking-[-0.01em]">{title}</h2>
        {note ? <p className="mt-0.5 text-[0.8125rem] text-muted-foreground group-has-data-[unconfirmed]/ws:invisible">{note}</p> : null}
      </div>
      {children}
    </div>
  );
}

/** A work surface. */
export function Surface({ className, ...props }: React.ComponentProps<"section">) {
  return <section className={cn("min-w-0 rounded-xl border bg-card", className)} {...props} />;
}

export function SurfaceHead({ id, title, children }: { id: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-5 pt-4 pb-3">
      <h3 id={id} className="text-[0.9375rem] font-semibold">
        {title}
      </h3>
      {children}
    </div>
  );
}
