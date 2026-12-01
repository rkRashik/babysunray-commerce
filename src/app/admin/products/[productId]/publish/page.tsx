import { randomUUID } from "node:crypto";
import { Check, ChevronDown, CircleDashed } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db/client";
import { roleHasPermission } from "@/modules/auth/permissions";
import { userNames } from "@/modules/auth/staff";
import { publicationHistory } from "@/modules/catalogue/publication";
import { reviewHistory } from "@/modules/catalogue/review";
import { publishProductAction, reviewProductAction, withdrawProductAction } from "../../../actions";
import { ActionForm } from "../../../_components/action-form";
import { formatTime, noticeFor } from "../../../_components/shell";
import { requireAdmin } from "../../../_lib/session";
import { bdt } from "../../../orders/_components/labels";
import { ProductWorkspace, SectionHeading, Surface, SurfaceHead } from "../../_components/product-workspace";
import { isRequired, levelOf, loadProduct, publishProgress, SECTIONS, sectionHref, stockTotals } from "../../_lib/workspace";

export const metadata = { title: "Review and publish · Product · Admin" };

type Props = { params: Promise<{ productId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const History = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <details className="text-sm">
    <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-muted-foreground hover:text-foreground lg:min-h-8">{label}</summary>
    <ul className="mt-1 space-y-1 border-l-2 pl-3">{children}</ul>
  </details>
);

// Review and publish: what customers will see, the one list of what is still missing, a review of the content exactly as it
// is now, then publishing that content under the rule in force. Publishing and withdrawing ask first.
export default async function PublishPage({ params, searchParams }: Props) {
  const principal = await requireAdmin("catalog:read", "stock:read");
  const { productId } = await params;
  const w = await loadProduct(productId);
  const { product, review, rule, publication } = w;
  const db = getDb();
  const [history, published, { done }] = await Promise.all([reviewHistory(db, product.id), publicationHistory(db, product.id), searchParams]);
  const reviewers = await userNames(db, history.map((h) => h.reviewedByUserId));
  const canWrite = roleHasPermission(principal.role, "catalog:write");
  const canReview = roleHasPermission(principal.role, "catalog:review");
  const canPublish = roleHasPermission(principal.role, "catalog:publish");
  const draft = product.status === "draft";
  const progress = publishProgress(w);
  const met = w.readiness.filter((i) => i.met);
  // Needed items first, each once.
  const missing = w.readiness.filter((i) => !i.met).sort((a, b) => Number(isRequired(b, rule)) - Number(isRequired(a, rule)));
  const required = missing.filter((i) => isRequired(i, rule));
  const active = product.variants.filter((v) => v.status === "active");
  const blocked = draft && publication.blockers.length > 0;
  const reviewable = draft && !review?.current && review && canReview;
  const texts: [string, string | null, string | null][] = [
    ["Name", product.nameEn, product.nameBn],
    ["Description", product.descriptionEn, product.descriptionBn],
    ["Fabric", product.fabricEn, product.fabricBn],
    ["Care", product.careEn, product.careBn],
  ];
  const described = (key: "altEn" | "altBn") => product.media.length > 0 && product.media.every((m) => m[key]);
  const tick = (ok: boolean) => (ok ? <Check role="img" aria-label="Written" className="size-4 text-success" strokeWidth={2.25} /> : <span className="text-[0.8125rem] font-medium text-destructive">Missing</span>);

  return (
    <ProductWorkspace w={w} section="publish" principal={principal} notice={noticeFor(done)}>
      <SectionHeading title="Review and publish" />

      <Surface aria-label="Publishing" className="space-y-3 p-5">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0 flex-1 basis-64 space-y-0.5">
            <p className="font-semibold" data-testid="publication-state">
              {product.status === "published"
                ? "Published: customers who can open the shop see this product. It cannot be edited until you withdraw it."
                : product.status === "archived"
                  ? "Archived: never shown to customers."
                  : `Draft: not shown to customers. ${progress.done} of ${progress.total} things needed are done.`}
            </p>
            <p className="text-sm text-muted-foreground" data-testid="review-state">
              {!review?.reviewedAt
                ? "Not reviewed yet."
                : review.current
                  ? `Reviewed on ${formatTime(review.reviewedAt)}; the content has not changed since.`
                  : `Outdated: reviewed on ${formatTime(review.reviewedAt)}, and the content (text, claims, sizes, photos, SKUs or prices) has changed since.`}
            </p>
          </div>
          <div className="flex flex-wrap items-start gap-2 max-sm:w-full">
            {reviewable ? (
              <ActionForm
                action={reviewProductAction}
                idempotencyKey={randomUUID()}
                hidden={{ productId: product.id, contentSha256: review.contentSha256 }}
                submitLabel="Mark the current content as reviewed"
                variant={required.length ? "secondary" : "primary"}
              />
            ) : null}
            {draft && !blocked && canPublish ? (
              <ActionForm
                action={publishProductAction}
                idempotencyKey={randomUUID()}
                hidden={{ productId: product.id, contentSha256: publication.contentSha256 }}
                submitLabel="Publish to the shop"
                confirm="Publish this product exactly as it is now? Customers who can open the shop will see it at once."
              />
            ) : null}
            {product.status === "published" ? (
              <>
                <Button asChild variant="outline">
                  <Link href={`/en/products/${product.slug}`}>Open in the shop</Link>
                </Button>
                {canPublish ? (
                  <ActionForm
                    action={withdrawProductAction}
                    idempotencyKey={randomUUID()}
                    hidden={{ productId: product.id, version: String(product.version) }}
                    submitLabel="Withdraw from the shop"
                    variant="secondary"
                    confirm="Withdraw this product? It leaves the shop at once and becomes an editable draft. Orders and stock are not changed."
                  />
                ) : null}
              </>
            ) : null}
          </div>
        </div>
        {blocked ? (
          <p className="rounded-lg bg-warning-soft px-4 py-2.5 text-sm text-warning" data-testid="publication-blockers">
            <span className="font-semibold">Not yet:</span>{" "}
            {publication.blockers
              .map((b) => (b === "no_approved_rule" ? "Publishing is off until you approve your publication requirements." : b === "not_draft" ? "Only a draft can be published." : null))
              .filter(Boolean)
              .join(" ") || `${publication.blockers.length === 1 ? "1 thing is" : `${publication.blockers.length} things are`} still needed.`}
          </p>
        ) : null}
        {draft && !blocked && !canPublish ? (
          <p className="text-sm font-medium" data-testid="publish-needs-owner">
            Ready to publish. Publishing is for the Owner: ask them to publish it.
          </p>
        ) : null}
        <p className="text-[0.8125rem] text-muted-foreground" data-testid="publication-rule">
          {rule === null
            ? "Publishing is off until you approve your publication requirements (Settings, Publication requirements)."
            : rule.id === "i6-proposed-acceptance"
              ? "Test shop (staging database): a trial set of requirements applies (every checklist item and a current review). It is not your approved set; each publication records it."
              : "Your approved publication requirements apply."}{" "}
          A review records that you checked this content as it is now; it publishes nothing.
        </p>
      </Surface>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <Surface aria-labelledby="sees">
            <SurfaceHead id="sees" title="What customers will see" />
            <div className="px-5 pb-4">
              {product.media.length ? (
                <ul className="flex flex-wrap gap-2" aria-label="Photos">
                  {product.media.map((m, i) => (
                    <li key={m.id}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/admin/media/${m.id}?w=320`} alt={m.altEn ?? `Photo ${i + 1} (no English description yet)`} className="aspect-[4/5] w-16 rounded-md border bg-muted object-cover" />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No photos</p>
              )}
            </div>
            {active.length ? (
              <table className="w-full border-t text-sm">
                <caption className="sr-only">Sizes on sale with price and stock</caption>
                <thead className="text-xs text-muted-foreground">
                  <tr>
                    {["Size", "Colour", "Price", "On hand"].map((h, i) => (
                      <th key={h} scope="col" className={`px-2 py-2 font-medium first:pl-5 last:pr-5 ${i > 1 ? "text-right" : "text-left"}`}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {active.map((v) => (
                    <tr key={v.id} className="border-t">
                      <td className="py-2 pr-2 pl-5 font-medium break-words">{v.size ?? "No size"}</td>
                      <td className="px-2 py-2 break-words">{v.colour ?? "No colour"}</td>
                      <td className="px-2 py-2 text-right whitespace-nowrap tabular-nums">{bdt(v.pricePaisa)}</td>
                      <td className="py-2 pr-5 pl-2 text-right tabular-nums">{w.awaiting.has(v.id) ? <Badge tone="outline">Awaiting</Badge> : levelOf(w, v.id).onHand}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t font-semibold">
                    <th scope="row" colSpan={3} className="py-2 pr-2 pl-5 text-left">
                      Total on sale
                    </th>
                    <td className="py-2 pr-5 pl-2 text-right tabular-nums" data-testid="review-total">
                      {active.reduce((n, v) => n + levelOf(w, v.id).onHand, 0)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            ) : (
              <p className="border-t px-5 py-4 text-sm text-muted-foreground">No size on sale{stockTotals(w).onHand ? `; ${stockTotals(w).onHand} on hand in deactivated sizes` : ""}</p>
            )}
          </Surface>

          <Surface aria-labelledby="words">
            <SurfaceHead id="words" title="English and Bangla" />
            <table className="w-full border-t text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2 pr-2 pl-5 text-left font-medium">
                    Text
                  </th>
                  <th scope="col" className="px-2 py-2 text-left font-medium">
                    English
                  </th>
                  <th scope="col" lang="bn" className="py-2 pr-5 pl-2 text-left font-medium">
                    বাংলা
                  </th>
                </tr>
              </thead>
              <tbody>
                {[...texts.map(([k, en, bn]) => [k, Boolean(en), Boolean(bn)] as const), ["Photo descriptions", described("altEn"), described("altBn")] as const].map(([k, en, bn]) => (
                  <tr key={k} className="border-t">
                    <th scope="row" className="py-2 pr-2 pl-5 text-left font-medium">
                      {k}
                    </th>
                    <td className="px-2 py-2">{tick(en)}</td>
                    <td className="py-2 pr-5 pl-2">{tick(bn)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <details className="group border-t px-5 py-2">
              <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground lg:min-h-8 [&::-webkit-details-marker]:hidden">
                <ChevronDown aria-hidden="true" className="size-4 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" />
                Read the text
              </summary>
              <dl className="divide-y pb-2" data-testid="product-text">
                {[...texts, ["Size guidance", product.sizeGuidanceEn, product.sizeGuidanceBn] as [string, string | null, string | null]].map(([k, en, bn]) =>
                  en || bn ? (
                    <div key={k} className="space-y-1 py-3 text-sm">
                      <dt className="text-[0.8125rem] text-muted-foreground">{k}</dt>
                      {en ? <dd className="whitespace-pre-line break-words">{en}</dd> : null}
                      {bn ? (
                        <dd lang="bn" className="whitespace-pre-line break-words">
                          {bn}
                        </dd>
                      ) : null}
                    </div>
                  ) : null,
                )}
              </dl>
            </details>
          </Surface>
        </div>

        <div className="min-w-0 space-y-5" data-testid="readiness">
          {missing.length || (draft && !review?.current) ? (
            <Surface aria-labelledby="needed">
              <SurfaceHead id="needed" title="Still needed" />
              <ul className="divide-y border-t">
                {missing.map((i) => {
                  const section = SECTIONS.find((s) => s.items.includes(i.id));
                  const needed = isRequired(i, rule);
                  return (
                    <li key={i.id} data-testid={`readiness-${i.id}`} data-met="false" className="grid grid-cols-[1rem_minmax(0,1fr)_auto] items-start gap-x-2.5 px-5 py-2.5 text-sm">
                      <CircleDashed aria-hidden="true" className="mt-0.5 size-4 text-muted-foreground" />
                      <span className="min-w-0">
                        <span className={needed ? "font-medium" : ""}>{i.label}</span>
                        <span className="sr-only"> (not done)</span>
                        <span className="block text-[0.8125rem] text-muted-foreground">
                          {needed ? "Needed" : i.basis === "pending" ? "Proposed" : "Optional"}. {i.detail}
                        </span>
                      </span>
                      {section && draft && canWrite ? (
                        <Link href={sectionHref(product.id, section.key)} className="-my-2 inline-flex min-h-11 items-center px-1 font-medium text-ring lg:my-0 lg:min-h-6">
                          Fix<span className="sr-only">: {i.label}</span>
                        </Link>
                      ) : null}
                    </li>
                  );
                })}
                {draft && !review?.current ? (
                  <li className="grid grid-cols-[1rem_minmax(0,1fr)] gap-x-2.5 px-5 py-2.5 text-sm">
                    <CircleDashed aria-hidden="true" className="mt-0.5 size-4 text-muted-foreground" />
                    <span>
                      <span className="font-medium">Content reviewed</span>
                      <span className="block text-[0.8125rem] text-muted-foreground">Needed. {canReview ? "Mark it above once the content is right." : "The Owner or a Store Manager reviews it."}</span>
                    </span>
                  </li>
                ) : null}
              </ul>
            </Surface>
          ) : null}
          {met.length ? (
            <details className="group rounded-xl border bg-card">
              <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-5 text-sm font-medium [&::-webkit-details-marker]:hidden">
                <Check aria-hidden="true" className="size-4 text-success" strokeWidth={2.25} />
                {met.length} of {w.readiness.length} done
                <ChevronDown aria-hidden="true" className="ml-auto size-4 text-muted-foreground transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" />
              </summary>
              <ul className="divide-y border-t">
                {met.map((i) => (
                  <li key={i.id} data-testid={`readiness-${i.id}`} data-met="true" className="flex gap-2.5 px-5 py-2.5 text-sm text-muted-foreground">
                    <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" strokeWidth={2.25} />
                    {i.label}
                    <span className="sr-only"> (done)</span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          {history.length || published.length ? (
            <Surface aria-label="History" className="px-5 py-2.5">
              {history.length ? (
                <History label={`Review history (${history.length})`}>
                  {history.map((h) => (
                    <li key={h.id}>
                      {formatTime(h.createdAt)} by {reviewers.get(h.reviewedByUserId) ?? "an Admin user"}
                      <span className="text-muted-foreground">{(h.openItems as string[]).length ? `, open then: ${(h.openItems as string[]).join(", ")}` : ", nothing open"}</span>
                    </li>
                  ))}
                </History>
              ) : null}
              {published.length ? (
                <History label={`Publication history (${published.length})`}>
                  {published.map((e) => (
                    <li key={e.id}>
                      {formatTime(e.createdAt)}: {e.event}
                      {e.ruleId ? ` under ${e.ruleId === "i6-proposed-acceptance" ? "the proposed rule (acceptance)" : e.ruleId}` : ""}
                    </li>
                  ))}
                </History>
              ) : null}
            </Surface>
          ) : null}
        </div>
      </div>
    </ProductWorkspace>
  );
}
