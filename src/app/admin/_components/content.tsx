import { languages } from "@/modules/catalogue/content";
import type { ReadinessBasis } from "@/modules/catalogue/readiness";

// Product content helpers for Admin: which languages a field has, and the readiness checklist's groups.

/** "English ✓ · Bangla missing", as text (not colour alone), for one bilingual field. */
export function LanguageStatus({ en, bn }: { en: string | null; bn: string | null }) {
  const has = languages(en, bn);
  const part = (label: string, ok: boolean) => (
    <span className={ok ? "text-gray-700" : "font-semibold text-amber-900"}>
      {label} {ok ? "✓" : "missing"}
    </span>
  );
  return (
    <span className="text-xs">
      {part("English", has.en)} · {part("Bangla", has.bn)}
    </span>
  );
}

/**
 * The checklist in business terms. With a publication rule in force: what publishing needs (the founder-stated items plus
 * the rule's) and optional improvements. Without one: the required information, the proposed requirements, and optional
 * improvements. The same grouping is used by the preparation overview.
 */
export function readinessGroups<T extends { id: string; basis: ReadinessBasis }>(items: T[], rule: { items: readonly string[] } | null) {
  if (rule) {
    const required = (i: T) => i.basis === "approved" || rule.items.includes(i.id);
    return [
      { key: "required", title: "Needed to publish", note: "Your publication requirements and the basic product information.", items: items.filter(required) },
      { key: "optional", title: "Optional improvements", note: "Help customers choose; not needed to publish.", items: items.filter((i) => !required(i)) },
    ];
  }
  return [
    { key: "required", title: "Product information", note: "Every product needs these.", items: items.filter((i) => i.basis === "approved") },
    { key: "proposed", title: "Proposed requirements", note: "Not decided yet: choose what every product needs in Settings, Publication requirements.", items: items.filter((i) => i.basis === "pending") },
    { key: "optional", title: "Optional improvements", note: "Help customers choose; never required.", items: items.filter((i) => i.basis === "recommended") },
  ];
}
