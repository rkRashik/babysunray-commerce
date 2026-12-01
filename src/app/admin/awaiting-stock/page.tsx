import { getDb } from "@/db/client";
import { awaitingFirstStock, MAX_AWAITING } from "@/modules/inventory/opening-stock";
import { AdminShell, productTitle } from "../_components/shell";
import { requireAdmin } from "../_lib/session";
import { AwaitingList } from "./awaiting-list";

export const metadata = { title: "Awaiting first stock · Admin" };

// The handoff: sizes someone added without stock, for whoever may receive it. A size leaves the list with its first receipt.
export default async function AwaitingStockPage() {
  const principal = await requireAdmin("stock:receive", "stock:read", "catalog:read");
  const awaiting = await awaitingFirstStock(getDb());
  const groups = Object.values(
    Object.groupBy(awaiting, (a) => a.productId),
  ).map((sizes) => {
    const { title, lang } = productTitle(sizes![0]);
    return { productId: sizes![0].productId, title, lang, sizes: sizes!.map(({ variantId, sku, size, colour }) => ({ variantId, sku, size, colour })) };
  });
  return (
    <AdminShell
      title="Awaiting first stock"
      current="awaiting"
      design="new"
      description={awaiting.length >= MAX_AWAITING ? `The first ${MAX_AWAITING} sizes that have never had stock.` : "Sizes that have never had stock. Each leaves this list with its first receipt."}
    >
      <AwaitingList groups={groups} userId={principal.userId} />
    </AdminShell>
  );
}
