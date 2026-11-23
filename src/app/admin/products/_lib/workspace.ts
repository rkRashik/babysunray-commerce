import "server-only";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/db/client";
import { publicationRuleFor, publicationState } from "@/modules/catalogue/publication";
import { evaluateReadiness, type ReadinessItem } from "@/modules/catalogue/readiness";
import { reviewStates } from "@/modules/catalogue/review";
import { getProductWithVariants } from "@/modules/catalogue/service";
import { DomainError } from "@/modules/domain-error";

// The product workspace's shared reading: the product, the publication rule in force, its review and what publishing
// still needs. Read once per request (React cache): the workspace frame and the section page use the same answer.

export const loadProduct = cache(async (productId: string) => {
  const db = getDb();
  const product = await getProductWithVariants(db, productId).catch((error: unknown) => {
    if (error instanceof DomainError && (error.code === "PRODUCT_NOT_FOUND" || error.code === "INVALID_INPUT")) notFound();
    throw error;
  });
  const [rule, reviews] = await Promise.all([publicationRuleFor(db), reviewStates(db, [product.id])]);
  const publication = await publicationState(db, product.id, rule);
  return { product, rule, review: reviews.get(product.id), publication, readiness: evaluateReadiness(product) };
});

export type Workspace = Awaited<ReturnType<typeof loadProduct>>;
export type SectionKey = "overview" | "details" | "photos" | "variants" | "sizechart" | "publish";

/** The workspace's sections in working order, the route of each and the checklist items it answers. */
export const SECTIONS: { key: SectionKey; label: string; path: string; items: string[]; purpose: string }[] = [
  { key: "overview", label: "Overview", path: "", items: [], purpose: "Where the product stands and what to do next" },
  { key: "details", label: "Details", path: "/edit", items: ["name", "description", "fabric", "care", "category"], purpose: "Names, description, fabric, care and category, in English and Bangla" },
  { key: "photos", label: "Photos", path: "/photos", items: ["photo", "alt"], purpose: "Photos in the order customers see them, each described" },
  { key: "variants", label: "Sizes and prices", path: "/variants", items: ["variant", "sizes"], purpose: "One variant per size and colour, with its price, SKU and stock" },
  { key: "sizechart", label: "Size chart", path: "/measurements", items: ["measurements"], purpose: "Measurements in centimetres for every size on sale" },
  { key: "publish", label: "Review and publish", path: "/publish", items: [], purpose: "Check the content, then put it in the shop" },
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

/** Progress toward publishing: required checklist items met, plus a current review. */
export function publishProgress(w: Workspace): { done: number; total: number } {
  const required = w.readiness.filter((i) => isRequired(i, w.rule));
  return { done: required.filter((i) => i.met).length + (w.review?.current ? 1 : 0), total: required.length + 1 };
}

/** The one next thing to do, as the section that does it: the first missing required item, then the review. */
export function nextStep(w: Workspace): { key: SectionKey; text: string } | null {
  if (w.product.status !== "draft") return null;
  const missing = w.readiness.find((i) => !i.met && isRequired(i, w.rule) && SECTIONS.some((s) => s.items.includes(i.id)));
  if (missing) {
    const section = SECTIONS.find((s) => s.items.includes(missing.id))!;
    return { key: section.key, text: NEXT_TEXT[missing.id] ?? missing.label };
  }
  if (!w.review?.current) return { key: "publish", text: "Check the content and mark it as reviewed." };
  return { key: "publish", text: "Everything needed is done: publish when you are ready." };
}

const NEXT_TEXT: Record<string, string> = {
  name: "Add the product name in English and Bangla.",
  description: "Add the description in English and Bangla.",
  fabric: "Add the fabric in both languages and confirm it.",
  care: "Add the care instructions in English and Bangla.",
  category: "Choose a category.",
  measurements: "Add the size chart measurements.",
  photo: "Add a product photo.",
  alt: "Describe each photo in English and Bangla.",
  variant: "Add a size with its price.",
  sizes: "Give every active variant a size.",
};
