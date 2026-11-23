import { randomUUID } from "node:crypto";
import { Check } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db/client";
import { cn } from "@/lib/utils";
import { roleHasPermission } from "@/modules/auth/permissions";
import { userNames } from "@/modules/auth/staff";
import { publicationHistory } from "@/modules/catalogue/publication";
import { reviewHistory } from "@/modules/catalogue/review";
import { publishProductAction, reviewProductAction, withdrawProductAction } from "../../../actions";
import { ActionForm } from "../../../_components/action-form";
import { formatTime, noticeFor } from "../../../_components/shell";
import { requireAdmin } from "../../../_lib/session";
import { ProductWorkspace } from "../../_components/product-workspace";
import { isRequired, loadProduct, publishProgress, sectionHref } from "../../_lib/workspace";

export const metadata = { title: "Review and publish · Product · Admin" };

type Props = { params: Promise<{ productId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/** One step toward the shop; a finished step shows a tick instead of its number. */
function Step({ n, title, done, last = false, children }: { n: number; title: string; done: boolean; last?: boolean; children: React.ReactNode }) {
  return (
    <li className="relative grid grid-cols-[2rem_minmax(0,1fr)] gap-x-4 pb-8 last:pb-0" data-step={n} data-done={done}>
      {last ? null : <span aria-hidden="true" className="absolute top-9 bottom-1 left-4 w-px -translate-x-1/2 bg-border" />}
      <span
        aria-hidden="true"
        className={cn("relative z-[1] flex size-8 items-center justify-center rounded-full text-sm font-semibold", done ? "bg-tape text-white" : "border-2 border-[#cfc7bc] bg-card text-foreground")}
      >
        {done ? <Check className="size-4" strokeWidth={3} /> : n}
      </span>
      <div className="min-w-0 space-y-3">
        <h3 className="pt-1 font-semibold">
          {title} <span className="sr-only">{done ? "(done)" : "(not done)"}</span>
        </h3>
        {children}
      </div>
    </li>
  );
}

// Review and publish: complete the information, record a review of the content exactly as it is now, then publish that
// content under the rule in force. Publishing and withdrawing ask first; each is recorded in the history below.
export default async function PublishPage({ params, searchParams }: Props) {
  const principal = await requireAdmin("catalog:read");
  const { productId } = await params;
  const w = await loadProduct(productId);
  const { product, review, rule, publication } = w;
  const db = getDb();
  const [history, published, { done }] = await Promise.all([reviewHistory(db, product.id), publicationHistory(db, product.id), searchParams]);
  const reviewers = await userNames(db, history.map((h) => h.reviewedByUserId));
  const canReview = roleHasPermission(principal.role, "catalog:review");
  const canPublish = roleHasPermission(principal.role, "catalog:publish");
  const draft = product.status === "draft";
  const required = w.readiness.filter((i) => isRequired(i, rule));
  const missing = required.filter((i) => !i.met);
  const progress = publishProgress(w);

  return (
    <ProductWorkspace w={w} section="publish" principal={principal} notice={noticeFor(done)}>
      <div className="max-w-3xl space-y-5">
        <div>
          <h2 className="text-lg font-semibold tracking-[-0.01em]">Review and publish</h2>
          <p className="text-sm text-muted-foreground" data-testid="publication-state">
            {product.status === "published"
              ? "Published: customers who can open the shop see this product. It cannot be edited until you withdraw it."
              : product.status === "archived"
                ? "Archived: never shown to customers."
                : `Draft: not shown to customers. ${progress.done} of ${progress.total} things needed are done.`}
          </p>
        </div>

        <section aria-label="Publishing" className="rounded-xl border bg-card p-5 shadow-panel lg:p-6">
          <ol>
            <Step n={1} title="Complete the product information" done={missing.length === 0}>
              {missing.length ? (
                <ul className="space-y-1.5 text-sm">
                  {missing.map((i) => (
                    <li key={i.id} className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span>{i.label}</span>
                      <span className="text-[0.8125rem] text-muted-foreground">{i.detail}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Everything needed to publish is filled in.</p>
              )}
              {missing.length && draft ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={sectionHref(product.id, "overview")}>See the checklist</Link>
                </Button>
              ) : null}
            </Step>
            <Step n={2} title="Mark the content as reviewed" done={Boolean(review?.current)}>
              <p className="text-sm" data-testid="review-state">
                {!review?.reviewedAt
                  ? "Not reviewed yet."
                  : review.current
                    ? `Reviewed on ${formatTime(review.reviewedAt)}; the content has not changed since.`
                    : `Outdated: reviewed on ${formatTime(review.reviewedAt)}, and the content (text, claims, sizes, photos, SKUs or prices) has changed since.`}
              </p>
              <p className="text-[0.8125rem] text-muted-foreground">A review records that you checked this content as it is now. It does not publish the product or make it visible to anyone.</p>
              {draft && !review?.current && review && canReview ? (
                <ActionForm action={reviewProductAction} idempotencyKey={randomUUID()} hidden={{ productId: product.id, contentSha256: review.contentSha256 }} submitLabel="Mark the current content as reviewed" variant="secondary" />
              ) : null}
              {history.length ? (
                <details className="text-sm">
                  <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-muted-foreground hover:text-foreground lg:min-h-8">Review history ({history.length})</summary>
                  <ul className="mt-1 space-y-1 border-l-2 pl-3">
                    {history.map((h) => (
                      <li key={h.id}>
                        {formatTime(h.createdAt)} by {reviewers.get(h.reviewedByUserId) ?? "an Admin user"}
                        <span className="text-muted-foreground">{(h.openItems as string[]).length ? `, open then: ${(h.openItems as string[]).join(", ")}` : ", nothing open"}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </Step>
            <Step n={3} title={product.status === "published" ? "In the shop" : "Publish to the shop"} done={product.status === "published"} last>
              <p className="text-[0.8125rem] text-muted-foreground" data-testid="publication-rule">
                {rule === null
                  ? "Publishing is off until you approve your publication requirements (Settings, Publication requirements)."
                  : rule.id === "i6-proposed-acceptance"
                    ? "Test shop (staging database): a trial set of requirements applies (every checklist item and a current review). It is not your approved set; each publication records it."
                    : "Your approved publication requirements apply."}
              </p>
              {draft && publication.blockers.length ? (
                <p className="rounded-lg border border-[#ecd9a8] bg-warning-soft px-4 py-3 text-sm text-[#4f3500]" data-testid="publication-blockers">
                  <span className="font-semibold">Not yet:</span>{" "}
                  {publication.blockers
                    .map((b) => (b === "no_approved_rule" ? "Publishing is off until you approve your publication requirements." : b === "not_draft" ? "Only a draft can be published." : null))
                    .filter(Boolean)
                    .join(" ") || `${publication.blockers.length === 1 ? "1 thing is" : `${publication.blockers.length} things are`} still needed in steps 1 and 2.`}
                </p>
              ) : null}
              {draft && publication.blockers.length === 0 && !canPublish ? (
                <p className="text-sm" data-testid="publish-needs-owner">
                  Ready to publish. Publishing is for the Owner: ask them to publish it.
                </p>
              ) : null}
              {draft && publication.blockers.length === 0 && canPublish ? (
                <ActionForm
                  action={publishProductAction}
                  idempotencyKey={randomUUID()}
                  hidden={{ productId: product.id, contentSha256: publication.contentSha256 }}
                  submitLabel="Publish to the shop"
                  confirm="Publish this product exactly as it is now? Customers who can open the shop will see it at once."
                />
              ) : null}
              {product.status === "published" ? (
                <div className="flex flex-wrap items-start gap-2">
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
                </div>
              ) : null}
              {published.length ? (
                <details className="text-sm">
                  <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-muted-foreground hover:text-foreground lg:min-h-8">Publication history ({published.length})</summary>
                  <ul className="mt-1 space-y-1 border-l-2 pl-3">
                    {published.map((e) => (
                      <li key={e.id}>
                        {formatTime(e.createdAt)}: {e.event}
                        {e.ruleId ? ` under ${e.ruleId === "i6-proposed-acceptance" ? "the proposed rule (acceptance)" : e.ruleId}` : ""}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </Step>
          </ol>
        </section>
      </div>
    </ProductWorkspace>
  );
}
