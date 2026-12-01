import "server-only";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/db/client";
import { publicationRuleFor, publicationState } from "@/modules/catalogue/publication";
import { evaluateReadiness, type ReadinessItem } from "@/modules/catalogue/readiness";
import { reviewStates } from "@/modules/catalogue/review";
import { getProductWithVariants } from "@/modules/catalogue/service";
import { DomainError } from "@/modules/domain-error";
import { neverStocked } from "@/modules/inventory/opening-stock";
import { getStockLevels, type StockLevel } from "@/modules/inventory/service";

// The product workspace's shared reading: the product, the publication rule in force, its review and what publishing
// still needs. Read once per request (React cache): the workspace frame and the section page use the same answer.

export const loadProduct = cache(async (productId: string) => {
  const db = getDb();
  const product = await getProductWithVariants(db, productId).catch((error: unknown) => {
    if (error instanceof DomainError && (error.code === "PRODUCT_NOT_FOUND" || error.code === "INVALID_INPUT")) notFound();
    throw error;
  });
  const [rule, reviews, levels, unstocked] = await Promise.all([
    publicationRuleFor(db),
    reviewStates(db, [product.id]),
    getStockLevels(db, product.variants.map((v) => v.id)),
    neverStocked(db, product.id),
  ]);
  const publication = await publicationState(db, product.id, rule);
  return { product, rule, review: reviews.get(product.id), publication, readiness: evaluateReadiness(product), levels, neverStocked: new Set(unstocked.map((s) => s.variantId)) };
});

export type Workspace = Awaited<ReturnType<typeof loadProduct>>;
export type SectionKey = "overview" | "details" | "photos" | "variants" | "fabric" | "sizechart" | "publish";

/** The workspace's sections in preparation order: the route of each, the checklist items it answers, and whether it only edits. */
export const SECTIONS: { key: SectionKey; label: string; path: string; items: string[]; writes?: true }[] = [
  { key: "overview", label: "Overview", path: "", items: [] },
  { key: "details", label: "Name and description", path: "/edit", items: ["name", "description", "category"], writes: true },
  { key: "photos", label: "Photos", path: "/photos", items: ["photo", "alt"] },
  { key: "variants", label: "Sizes and stock", path: "/variants", items: ["variant", "sizes"] },
  { key: "fabric", label: "Fabric and care", path: "/fabric", items: ["fabric", "care"], writes: true },
  { key: "sizechart", label: "Size chart", path: "/measurements", items: ["measurements"], writes: true },
  { key: "publish", label: "Review and publish", path: "/publish", items: [] },
];

export const sectionHref = (productId: string, key: SectionKey) => `/admin/products/${productId}${SECTIONS.find((s) => s.key === key)!.path}`;

/** Whether an item is needed to publish: founder-approved items, plus the approved rule's (without a rule, approved only). */
export const isRequired = (item: ReadinessItem, rule: Workspace["rule"]) => item.basis === "approved" || Boolean((rule?.items as readonly string[] | undefined)?.includes(item.id));

export type SectionState = "done" | "todo" | "optional" | "none";

/** A section's state from its checklist items: something needed is missing, only optional things are, or it is complete. */
export function sectionState(key: SectionKey, w: Workspace): { state: SectionState; missing: number } {
  if (key === "overview") return { state: "none", missing: 0 };
  if (key === "publish") {
    if (w.product.status === "published") return { state: "done", missing: 0 };
    return { state: w.review?.current ? "done" : "todo", missing: w.review?.current ? 0 : 1 };
  }
  const items = w.readiness.filter((i) => SECTIONS.find((s) => s.key === key)!.items.includes(i.id));
  const needed = items.filter((i) => !i.met && isRequired(i, w.rule)).length;
  if (needed) return { state: "todo", missing: needed };
  const optional = items.filter((i) => !i.met).length;
  return { state: optional ? "optional" : "done", missing: optional };
}

const noStock: Pick<StockLevel, "onHand" | "reserved" | "available"> = { onHand: 0, reserved: 0, available: 0 };
export const levelOf = (w: Workspace, variantId: string) => w.levels.get(variantId) ?? noStock;

/**
 * The words used everywhere: an active size can be sold once the product is published; on hand is every piece in the room
 * (deactivated sizes too); reserved is held for orders; available is on hand less reserved, active sizes only.
 */
export function stockTotals(w: Workspace) {
  const active = w.product.variants.filter((v) => v.status === "active");
  const sum = (variants: typeof active, key: "onHand" | "reserved" | "available") => variants.reduce((n, v) => n + levelOf(w, v.id)[key], 0);
  return {
    activeSizes: active.length,
    availableSizes: active.filter((v) => levelOf(w, v.id).available > 0).length,
    deactivatedSizes: w.product.variants.length - active.length,
    onHand: sum(w.product.variants, "onHand"),
    activeOnHand: sum(active, "onHand"),
    reserved: sum(w.product.variants, "reserved"),
    available: sum(active, "available"),
  };
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** One line about where a section stands, in facts rather than marks. */
export function sectionNote(key: SectionKey, w: Workspace): string {
  const { product } = w;
  switch (key) {
    case "overview":
      return { draft: "Draft", published: "Published", archived: "Archived" }[product.status];
    case "details": {
      const missing = [product.nameEn && product.descriptionEn ? null : "English", product.nameBn && product.descriptionBn ? null : "Bangla"].filter(Boolean);
      return missing.length ? `${missing.join(" and ")} unfinished` : "English and Bangla";
    }
    case "photos":
      return product.media.length ? count(product.media.length, "photo") : "None yet";
    case "variants": {
      if (!product.variants.length) return "None yet";
      const t = stockTotals(w);
      return `${count(t.activeSizes, "active size")}, ${t.onHand} on hand`;
    }
    case "fabric":
      return product.fabricConfirmedAt ? "Fabric confirmed" : "Fabric not confirmed";
    case "sizechart": {
      const points = new Set(product.measurements.map((m) => m.point)).size;
      return points ? count(points, "measurement") : product.variants.some((v) => v.size) ? "Not started" : "Needs sizes first";
    }
    case "publish": {
      if (product.status === "published") return "In the shop";
      const { done, total } = publishProgress(w);
      return done === total ? "Nothing left" : `${total - done} left`;
    }
  }
}

/** Progress toward publishing: required checklist items met, plus a current review. */
export function publishProgress(w: Workspace): { done: number; total: number } {
  const required = w.readiness.filter((i) => isRequired(i, w.rule));
  return { done: required.filter((i) => i.met).length + (w.review?.current ? 1 : 0), total: required.length + 1 };
}

/** The one next thing to do, as the section that does it: the first missing required item, then the review. */
export function nextStep(w: Workspace): { key: SectionKey; text: string } | null {
  if (w.product.status !== "draft") return null;
  // In preparation order: what customers see and buy first, then the words.
  for (const key of ["photos", "variants", "details", "fabric", "sizechart"] as const) {
    const section = SECTIONS.find((s) => s.key === key)!;
    const missing = w.readiness.find((i) => !i.met && isRequired(i, w.rule) && section.items.includes(i.id));
    if (missing) return { key, text: NEXT_TEXT[missing.id] ?? missing.label };
  }
  if (!w.review?.current) return { key: "publish", text: "Check the content and mark it as reviewed" };
  return { key: "publish", text: "Publish when you are ready" };
}

const NEXT_TEXT: Record<string, string> = {
  name: "Add the name in English and Bangla",
  description: "Add the description in English and Bangla",
  fabric: "Add the fabric in both languages and confirm it",
  care: "Add the care instructions in English and Bangla",
  category: "Choose a category",
  measurements: "Fill in the size chart",
  photo: "Add a photo",
  alt: "Describe each photo in English and Bangla",
  variant: "Add a size with its price",
  sizes: "Give every active size a size name",
};
