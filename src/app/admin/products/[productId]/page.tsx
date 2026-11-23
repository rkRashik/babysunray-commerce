import { ArrowRight, Check, Circle, ImagePlus, Pencil } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/db/client";
import { cn } from "@/lib/utils";
import { roleHasPermission } from "@/modules/auth/permissions";
import { getStockLevels } from "@/modules/inventory/service";
import { formatTime, noticeFor } from "../../_components/shell";
import { requireAdmin } from "../../_lib/session";
import { bdt } from "../../orders/_components/labels";
import { ProductWorkspace } from "../_components/product-workspace";
import { isRequired, loadProduct, nextStep, SECTIONS, sectionHref } from "../_lib/workspace";

export const metadata = { title: "Product · Admin" };

type Props = { params: Promise<{ productId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/** A bilingual value as two lines, each language marked, a missing one said in words. */
function Bilingual({ label, en, bn }: { label: string; en: string | null; bn: string | null }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-[0.8125rem] font-medium text-muted-foreground">{label}</dt>
      <dd className="min-w-0 space-y-1.5 text-sm">
        <p className="whitespace-pre-line">{en ?? <span className="text-[#7a4a17]">English not written yet</span>}</p>
        <p lang="bn" className="whitespace-pre-line">
          {bn ?? (
            <span lang="en" className="text-[#7a4a17]">
              Bangla not written yet
            </span>
          )}
        </p>
      </dd>
    </div>
  );
}

// The product's overview: the one next step, the checklist of what publishing needs grouped by the section that does it,
// and the product at a glance. Every change happens in a section; this page only reads.
export default async function ProductPage({ params, searchParams }: Props) {
  const principal = await requireAdmin("catalog:read", "stock:read");
  const { productId } = await params;
  const w = await loadProduct(productId);
  const { product } = w;
  const [levels, { done }] = await Promise.all([getStockLevels(getDb(), product.variants.map((v) => v.id)), searchParams]);
  const canWrite = roleHasPermission(principal.role, "catalog:write");
  const draft = product.status === "draft";
  const stock = product.variants.map((v) => levels.get(v.id) ?? { variantId: v.id, onHand: 0, reserved: 0, available: 0 });
  const active = product.variants.filter((v) => v.status === "active");
  // On hand counts every variant; available counts the active ones only, since an inactive variant cannot be ordered.
  const onHand = stock.reduce((n, s) => n + s.onHand, 0);
  const available = stock.reduce((n, s, i) => n + (product.variants[i].status === "active" ? s.available : 0), 0);
  const next = nextStep(w);
  const itemsLeft = w.publication.blockers.filter((b) => b.startsWith("item:") || b === "review_not_current").length;
  const category = product.category ? (product.category.nameEn ?? product.category.nameBn) : null;
  const href = (key: Parameters<typeof sectionHref>[1]) => sectionHref(product.id, key);

  return (
    <ProductWorkspace w={w} section="overview" principal={principal} notice={noticeFor(done)}>
      <div className="space-y-6">
        {/* The one thing to do now, in words, with the button that goes there. */}
        <section aria-label="Next step" data-testid="next-step" className="relative overflow-hidden rounded-xl border bg-card px-5 py-4 shadow-panel">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <div className="min-w-0 flex-1 basis-72">
              {product.status === "published" ? (
                <p className="text-[0.9375rem] font-semibold">Customers who can open the shop see this product. Withdraw it to change it.</p>
              ) : product.status === "archived" ? (
                <p className="text-[0.9375rem] font-semibold">Archived products stay in your records only.</p>
              ) : w.publication.blockers.includes("no_approved_rule") ? (
                <>
                  <p className="text-[0.9375rem] font-semibold">Publishing is off until you approve your publication requirements.</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">{next ? `Meanwhile: ${next.text}` : "The product information is complete."}</p>
                </>
              ) : w.publication.blockers.length === 0 ? (
                <p className="text-[0.9375rem] font-semibold">Ready to publish.</p>
              ) : next ? (
                <>
                  <p className="text-[0.9375rem] font-semibold">Next: {next.text}</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {itemsLeft} {itemsLeft === 1 ? "thing" : "things"} left before you can publish
                  </p>
                </>
              ) : null}
            </div>
            {product.status === "published" ? (
              <Button asChild variant="outline">
                <Link href={`/en/products/${product.slug}`}>Open in the shop</Link>
              </Button>
            ) : draft && w.publication.blockers.includes("no_approved_rule") && roleHasPermission(principal.role, "settings:write") ? (
              <Button asChild variant="outline">
                <Link href="/admin/settings/publication">Publication requirements</Link>
              </Button>
            ) : draft && next && canWrite ? (
              <Button asChild>
                <Link href={href(next.key)}>
                  {next.key === "publish" ? (w.publication.blockers.length === 0 ? "Go to publishing" : "Go to the review") : `Go to ${SECTIONS.find((s) => s.key === next.key)!.label.toLowerCase()}`}
                  <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
            ) : null}
          </div>
        </section>

        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0 space-y-6">
            {/* What publishing needs, by the section that does it. */}
            <section aria-labelledby="checklist-heading">
              <Card>
                <CardHeader className="border-b">
                  <div>
                    <CardTitle id="checklist-heading">Checklist</CardTitle>
                    <CardDescription>
                      {w.rule ? "“Needed” items are your publication requirements; the rest help customers choose." : "“Needed” items every product has; “Proposed” ones wait for your publication requirements."}
                    </CardDescription>
                  </div>
                </CardHeader>
                <div data-testid="readiness" className="divide-y">
                  {SECTIONS.filter((s) => s.items.length).map((s) => {
                    const items = w.readiness.filter((i) => s.items.includes(i.id));
                    return (
                      <div key={s.key} className="grid gap-2 px-5 py-3.5 md:grid-cols-[10rem_minmax(0,1fr)] md:gap-6">
                        <h3 className="pt-0.5 text-sm font-semibold">
                          <Link href={href(s.key)} className="inline-flex min-h-11 items-center text-foreground no-underline hover:underline lg:min-h-0">
                            {s.label}
                          </Link>
                        </h3>
                        <ul className="space-y-2.5">
                          {items.map((i) => {
                            const needed = isRequired(i, w.rule);
                            return (
                              <li key={i.id} data-testid={`readiness-${i.id}`} data-met={i.met} className="flex items-start gap-2.5 text-sm">
                                <span aria-hidden="true" className={cn("mt-0.5 inline-flex size-4.5 shrink-0 items-center justify-center rounded-full", i.met ? "bg-tape text-white" : "text-[#b3a99e]")}>
                                  {i.met ? <Check className="size-3" strokeWidth={3.5} /> : <Circle className="size-4.5" strokeWidth={2} />}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className={cn("font-medium", i.met && "text-muted-foreground")}>{i.label}</span> <span className="sr-only">{i.met ? "(done)" : "(not done)"}</span>
                                  {!i.met ? <span className="block text-[0.8125rem] text-muted-foreground">{i.detail}</span> : null}
                                </span>
                                {!i.met ? (
                                  <Badge tone={needed ? "tape" : "outline"} className="mt-px">
                                    {needed ? "Needed" : i.basis === "pending" ? "Proposed" : "Optional"}
                                  </Badge>
                                ) : null}
                                {!i.met && draft && canWrite ? (
                                  <Link href={href(s.key)} className="-my-2 inline-flex min-h-11 shrink-0 items-center px-1 text-[0.8125rem] font-semibold underline lg:my-0 lg:min-h-0 lg:py-1">
                                    Fix<span className="sr-only">: {i.label}</span>
                                  </Link>
                                ) : null}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    );
                  })}
                  {w.readiness
                    .filter((i) => !SECTIONS.some((s) => s.items.includes(i.id)))
                    .map((i) => (
                      <p key={i.id} data-testid={`readiness-${i.id}`} data-met={i.met} className="px-5 py-3 text-[0.8125rem] text-muted-foreground">
                        <span className="font-medium text-foreground">{i.label}</span> (the whole shop): {i.detail}
                      </p>
                    ))}
                </div>
              </Card>
            </section>

            <section aria-labelledby="content-heading">
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle id="content-heading">Product text</CardTitle>
                    <CardDescription>As customers will read it, in English and Bangla.</CardDescription>
                  </div>
                  {draft && canWrite ? (
                    <Button asChild variant="outline" size="sm">
                      <Link href={href("details")}>
                        <Pencil aria-hidden="true" />
                        Edit details
                      </Link>
                    </Button>
                  ) : null}
                </CardHeader>
                <CardContent>
                  <dl className="divide-y border-t">
                    <Bilingual label="Name" en={product.nameEn} bn={product.nameBn} />
                    <Bilingual label="Description" en={product.descriptionEn} bn={product.descriptionBn} />
                    <Bilingual label="Fabric" en={product.fabricEn} bn={product.fabricBn} />
                    <div className="grid gap-1 py-3 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4">
                      <dt className="text-[0.8125rem] font-medium text-muted-foreground">Fabric statement</dt>
                      <dd className="text-sm" data-testid="fabric-confirmation">
                        {product.fabricConfirmedAt ? `Confirmed by you on ${formatTime(product.fabricConfirmedAt)}` : "Not confirmed"}
                      </dd>
                    </div>
                    <Bilingual label="Care" en={product.careEn} bn={product.careBn} />
                    {product.sizeGuidanceEn || product.sizeGuidanceBn ? <Bilingual label="Size guidance" en={product.sizeGuidanceEn} bn={product.sizeGuidanceBn} /> : null}
                  </dl>
                </CardContent>
              </Card>
            </section>
          </div>

          <aside aria-label="At a glance" className="space-y-6">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle>At a glance</CardTitle>
              </CardHeader>
              <CardContent>
                <dl className="divide-y text-sm" data-testid="product-glance">
                  {(
                    [
                      ["Price", active.length ? null : "No price yet"],
                      ["Variants", `${active.length} active${product.variants.length > active.length ? ` of ${product.variants.length}` : ""}`],
                      ["On hand", String(onHand)],
                      ["Available for orders", String(available)],
                      ["Category", category ?? "None yet"],
                      ["Featured", product.featured ? "Yes" : "No"],
                    ] as const
                  ).map(([term, value]) => (
                    <div key={term} className="flex items-baseline justify-between gap-3 py-2">
                      <dt className="text-muted-foreground">{term}: </dt>
                      <dd className="text-right font-semibold tabular-nums" lang={term === "Category" && product.category && !product.category.nameEn ? "bn" : undefined}>
                        {term === "Price" && active.length
                          ? (() => {
                              const prices = active.map((v) => v.pricePaisa);
                              return Math.min(...prices) === Math.max(...prices) ? bdt(prices[0]) : `${bdt(Math.min(...prices))} – ${bdt(Math.max(...prices))}`;
                            })()
                          : value}
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 text-xs text-muted-foreground">
                  Web address {product.slug}. Created {formatTime(product.createdAt)}; last changed {formatTime(product.updatedAt)}.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle>Photos</CardTitle>
                <Button asChild variant="ghost" size="sm" className="-mr-2">
                  <Link href={href("photos")}>{draft && canWrite ? "Manage" : "View"}</Link>
                </Button>
              </CardHeader>
              <CardContent>
                {product.media.length ? (
                  <ul className="grid grid-cols-3 gap-2" aria-label="Photos">
                    {product.media.slice(0, 6).map((m, i) => (
                      <li key={m.id} className="relative">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={`/admin/media/${m.id}?w=320`} alt={m.altEn ?? "Product photo (no English description yet)"} className="aspect-[4/5] w-full rounded-md border bg-muted object-cover" />
                        {i === 0 ? <span className="absolute top-1 left-1 rounded bg-card/95 px-1 text-[0.6875rem] font-semibold shadow-panel">Main</span> : null}
                      </li>
                    ))}
                  </ul>
                ) : draft && canWrite ? (
                  <Link
                    href={href("photos")}
                    className="flex flex-col items-center justify-center gap-1.5 rounded-lg border-[1.5px] border-dashed border-[#cfc7bc] px-4 py-6 text-center text-sm text-muted-foreground no-underline hover:border-input hover:text-foreground"
                  >
                    <ImagePlus aria-hidden="true" className="size-5 text-tape-strong" />
                    <span className="font-semibold text-foreground">Add photos</span>
                    The first photo is the one customers see first.
                  </Link>
                ) : (
                  <p className="text-sm text-muted-foreground">No photos.</p>
                )}
              </CardContent>
            </Card>
          </aside>
        </div>
      </div>
    </ProductWorkspace>
  );
}
