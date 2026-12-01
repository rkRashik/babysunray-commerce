import { getDb } from "@/db/client";
import { MAX_NEVER_STOCKED, neverStocked } from "@/modules/inventory/opening-stock";
import { AdminShell, productTitle } from "../_components/shell";
import { requireAdmin } from "../_lib/session";
import { NeverStockedList } from "./never-stocked-list";

export const metadata = { title: "Never stocked · Admin" };

// Active sizes without any stock movement, for whoever may receive stock. Whether stock is expected is not recorded, so the
// page does not say it is; a size leaves the list with its first receipt.
export default async function NeverStockedPage() {
  const principal = await requireAdmin("stock:receive", "stock:read", "catalog:read");
  const sizesWithout = await neverStocked(getDb());
  const groups = Object.values(
    Object.groupBy(sizesWithout, (a) => a.productId),
  ).map((sizes) => {
    const { title, lang } = productTitle(sizes![0]);
    return { productId: sizes![0].productId, title, lang, sizes: sizes!.map(({ variantId, sku, size, colour }) => ({ variantId, sku, size, colour })) };
  });
  return (
    <AdminShell
      title="Never stocked"
      current="neverstocked"
      design="new"
      description={`${sizesWithout.length >= MAX_NEVER_STOCKED ? `The first ${MAX_NEVER_STOCKED} active` : "Active"} sizes with no stock recorded yet. A size that stays at 0 on purpose is listed too.`}
    >
      <NeverStockedList groups={groups} userId={principal.userId} />
    </AdminShell>
  );
}
