import { ArrowRight, ImagePlus } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { roleHasPermission } from "@/modules/auth/permissions";
import { formatTime, noticeFor } from "../../_components/shell";
import { requireAdmin } from "../../_lib/session";
import { bdt } from "../../orders/_components/labels";
import { ProductWorkspace, Surface, SurfaceHead } from "../_components/product-workspace";
import { levelOf, loadProduct, nextStep, SECTIONS, sectionHref, stockTotals } from "../_lib/workspace";

export const metadata = { title: "Product · Admin" };

type Props = { params: Promise<{ productId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

// The product's overview: the one next step, the product at a glance and its stock by size. Every change happens in a
// section; what is still missing is listed once, under Review and publish.
export default async function ProductPage({ params, searchParams }: Props) {
  const principal = await requireAdmin("catalog:read", "stock:read");
  const { productId } = await params;
  const w = await loadProduct(productId);
  const { product, publication } = w;
  const { done } = await searchParams;
  const canWrite = roleHasPermission(principal.role, "catalog:write");
  const canReceive = roleHasPermission(principal.role, "stock:receive");
  const draft = product.status === "draft";
  const active = product.variants.filter((v) => v.status === "active");
  const prices = active.map((v) => v.pricePaisa);
  const [low, high] = [Math.min(...prices), Math.max(...prices)];
  const totals = stockTotals(w);
  const next = nextStep(w);
  const left = publication.blockers.filter((b) => b.startsWith("item:") || b === "review_not_current").length;
  const href = (key: Parameters<typeof sectionHref>[1]) => sectionHref(product.id, key);
  const tallest = Math.max(1, ...product.variants.map((v) => levelOf(w, v.id).onHand));
  const categoryBn = Boolean(product.category && !product.category.nameEn);
  const cover = product.media[0];

  const step: { small: string; text: string; action?: { href: string; label: string; primary: boolean } } =
    product.status === "published"
      ? { small: "In the shop", text: "Customers who can open the shop see this product. Withdraw it to change it.", action: { href: `/en/products/${product.slug}`, label: "Open in the shop", primary: false } }
      : product.status === "archived"
        ? { small: "Archived", text: "Kept in your records only" }
        : !canWrite
          ? canReceive && w.neverStocked.size
            ? { small: "Draft, not shown to customers", text: `${w.neverStocked.size} ${w.neverStocked.size === 1 ? "size has" : "sizes have"} never been stocked`, action: { href: href("variants"), label: "Sizes and stock", primary: false } }
            : { small: "Draft", text: "Not shown to customers" }
          : publication.blockers.includes("no_approved_rule") && roleHasPermission(principal.role, "settings:write") && next?.key === "publish"
            ? { small: "Publishing is off", text: "Approve your publication requirements first", action: { href: "/admin/settings/publication", label: "Publication requirements", primary: true } }
            : next
              ? {
                  small: publication.blockers.length === 0 ? "Ready to publish" : left ? `Next, ${left} ${left === 1 ? "thing" : "things"} left before you can publish` : "Next",
                  text: next.text,
                  action: { href: href(next.key), label: next.key === "publish" ? "Review and publish" : SECTIONS.find((s) => s.key === next.key)!.label, primary: true },
                }
              : { small: "Draft", text: "Not shown to customers" };

  return (
    <ProductWorkspace w={w} section="overview" principal={principal} notice={noticeFor(done)}>
      <Surface aria-label="Next step" data-testid="next-step" className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{step.small}</p>
          <p className="font-semibold text-balance">{step.text}</p>
        </div>
        {step.action ? (
          <Button asChild variant={step.action.primary ? "default" : "outline"} className="max-sm:w-full">
            <Link href={step.action.href}>
              {step.action.label}
              {step.action.primary ? <ArrowRight aria-hidden="true" /> : null}
            </Link>
          </Button>
        ) : null}
      </Surface>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Surface aria-label="At a glance" className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-5 p-4 sm:grid-cols-[8rem_minmax(0,1fr)]">
          {cover ? (
            <Link href={href("photos")} aria-label={`Photos (${product.media.length})`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/admin/media/${cover.id}?w=640`} alt={cover.altEn ?? "Main photo (no English description yet)"} className="aspect-[4/5] w-full rounded-lg border bg-muted object-cover" />
            </Link>
          ) : draft && canWrite ? (
            <Link href={href("photos")} className="flex aspect-[4/5] flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-input bg-background text-sm font-medium text-foreground no-underline hover:bg-accent">
              <ImagePlus aria-hidden="true" className="size-5 text-muted-foreground" />
              Add photos
            </Link>
          ) : (
            <span className="flex aspect-[4/5] items-center justify-center rounded-lg border bg-muted text-sm text-muted-foreground">No photos</span>
          )}
          <dl className="divide-y self-start text-sm" data-testid="product-glance">
            {(
              [
                ["Price", prices.length ? (low === high ? bdt(low) : `${bdt(low)} – ${bdt(high)}`) : "No price yet"],
                ["Active sizes", product.variants.length ? `${totals.activeSizes}${totals.deactivatedSizes ? `, ${totals.deactivatedSizes} deactivated` : ""}` : "None yet"],
                ["Sizes available", totals.activeSizes ? `${totals.availableSizes} of ${totals.activeSizes}` : "0"],
                ["On hand", `${totals.onHand}${totals.onHand > totals.activeOnHand ? `, ${totals.onHand - totals.activeOnHand} deactivated` : ""}`],
                ["Reserved", String(totals.reserved)],
                ["Available", String(totals.available)],
                ["Category", product.category ? (product.category.nameEn ?? product.category.nameBn) : "None yet"],
                ["Web address", `/${product.slug}`],
              ] as const
            ).map(([term, value]) => (
              <div key={term} className="flex flex-wrap justify-between gap-x-3 py-1.5 first:pt-0 last:pb-0">
                <dt className="text-muted-foreground">{term}</dt>
                <dd lang={term === "Category" && categoryBn ? "bn" : undefined} className={cn("font-medium break-all tabular-nums sm:text-right", (term === "Price" || term === "Active sizes" || term === "On hand") && "break-normal whitespace-nowrap")}>
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </Surface>

        <Surface aria-labelledby="stock-by-size">
          <SurfaceHead id="stock-by-size" title="Stock by size">
            <Link href={href("variants")} className="-my-2 inline-flex min-h-11 items-center text-sm font-medium text-ring lg:my-0 lg:min-h-6">
              Sizes and stock
            </Link>
          </SurfaceHead>
          {product.variants.length === 0 ? (
            <p className="border-t px-5 py-5 text-sm text-muted-foreground">No sizes yet</p>
          ) : (
            <ul className="border-t px-5">
              {product.variants.map((v) => {
                const s = levelOf(w, v.id);
                const off = v.status !== "active";
                return (
                  <li key={v.id} className={cn("grid grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)_auto] items-center gap-x-3 border-t py-2.5 first:border-t-0", off && "text-muted-foreground")}>
                    <span className="min-w-0 text-sm">
                      <span className="block font-medium break-words">{v.size ?? "No size"}</span>
                      <span className="block text-xs break-words text-muted-foreground">{off ? "Deactivated" : v.colour}</span>
                    </span>
                    <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-muted">
                      <span className="block h-full rounded-full bg-[#a69c92]" style={{ width: `${(s.onHand / tallest) * 100}%` }} />
                    </span>
                    <span className="text-right text-[0.8125rem] whitespace-nowrap text-muted-foreground tabular-nums">
                      <b className="text-sm font-semibold text-foreground">{s.onHand}</b> on hand
                      <span className="block text-xs">{w.neverStocked.has(v.id) ? "Never stocked" : off ? null : `${s.available} available`}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Surface>
      </div>
      <p className="text-xs text-muted-foreground">
        Created {formatTime(product.createdAt)}. Last changed {formatTime(product.updatedAt)}.
      </p>
    </ProductWorkspace>
  );
}
