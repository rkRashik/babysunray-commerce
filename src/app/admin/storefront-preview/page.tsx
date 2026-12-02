import { CheckCircle2, CircleSlash, ExternalLink, Smartphone } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { AdminShell } from "../_components/shell";
import { Panel } from "../_components/work-panel";
import { requireAdmin } from "../_lib/session";

export const metadata = { title: "Storefront preview · Admin" };

// The entry to the private storefront preview: the one storefront design (docs/design/storefront-design-system.md), opened in
// English or Bangla. No customer can see it; the public shop stays closed by the launch gate, and its checkout records nothing.

const CHECKS: { title: string; note: string; en: string; bn: string }[] = [
  { title: "Home", note: "The first screen customers see.", en: "/admin/storefront-preview/en", bn: "/admin/storefront-preview/bn" },
  { title: "All products", note: "Categories, filters, prices and what is available.", en: "/admin/storefront-preview/en/products", bn: "/admin/storefront-preview/bn/products" },
  { title: "Bag and checkout", note: "Contact, delivery and review, then a confirmation. Nothing is ordered.", en: "/admin/storefront-preview/en/cart", bn: "/admin/storefront-preview/bn/cart" },
];

const REAL = ["Your products, drafts included, with their names, photos and descriptions", "Prices, sizes and what is available now", "Delivery charges and the checks an order would get"];
const SIMULATED = ["Checkout records no order and takes no money", "Stock does not change", "The bag is kept in this browser only"];

export default async function PreviewIndex() {
  await requireAdmin("storefront:preview");
  return (
    <AdminShell
      title="Storefront preview"
      current="preview"
      design="new"
      description="The shop as customers will see it, including drafts. Only you and your staff can open it."
      actions={
        <>
          <Button asChild variant="outline">
            <Link href="/admin/storefront-preview/en" data-testid="open-en">
              Open in English
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/admin/storefront-preview/bn" data-testid="open-bn">
              <span lang="bn">বাংলায় খুলুন</span>
            </Link>
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Panel id="check" title="What to check">
          <ul className="divide-y border-t">
            {CHECKS.map((c) => (
              <li key={c.title} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                <span className="min-w-0 flex-1 basis-56">
                  <span className="block font-medium">{c.title}</span>
                  <span className="block text-sm text-muted-foreground">{c.note}</span>
                </span>
                <span className="flex gap-2">
                  <Button asChild variant="outline" size="sm">
                    <Link href={c.en}>
                      English<span className="sr-only">: {c.title}</span>
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <Link href={c.bn}>
                      <span lang="bn">বাংলা</span>
                      <span className="sr-only">: {c.title}</span>
                    </Link>
                  </Button>
                </span>
              </li>
            ))}
            <li className="flex items-start gap-3 px-5 py-3 text-sm">
              <Smartphone aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span>
                <span className="font-medium">On a phone.</span> <span className="text-muted-foreground">The shop is designed for phones first. Open the preview on your own phone (sign in to Admin there), or make this window narrow.</span>
              </span>
            </li>
          </ul>
        </Panel>

        <Panel id="real" title="Real or simulated">
          <div className="space-y-4 border-t px-5 py-4 text-sm">
            <div>
              <p className="pb-1.5 text-xs font-semibold text-muted-foreground">Read from your shop now</p>
              <ul className="space-y-1.5">
                {REAL.map((r) => (
                  <li key={r} className="flex items-start gap-2">
                    <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
                    {r}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="pb-1.5 text-xs font-semibold text-muted-foreground">Only a simulation</p>
              <ul className="space-y-1.5">
                {SIMULATED.map((r) => (
                  <li key={r} className="flex items-start gap-2">
                    <CircleSlash aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    {r}
                  </li>
                ))}
              </ul>
            </div>
            <p className="flex items-start gap-2 border-t pt-3 text-xs text-muted-foreground">
              <ExternalLink aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
              The public shop is closed: opening it is a separate founder decision (Launch readiness).
            </p>
          </div>
        </Panel>
      </div>
    </AdminShell>
  );
}
