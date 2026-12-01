"use client";

import { PackagePlus, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ReceiveSheet, type ReceiveTarget, useUnconfirmedReceipts } from "../products/_components/receive-sheet";
import { sizeLabel } from "../products/_components/sizes-editor";

type Group = { productId: string; title: string; lang?: string; sizes: { variantId: string; sku: string; size: string | null; colour: string | null }[] };

export function NeverStockedList({ groups, userId }: { groups: Group[]; userId: string }) {
  const [receive, setReceive] = useState<ReceiveTarget | null>(null);
  const unconfirmed = useUnconfirmedReceipts(userId, groups.flatMap((g) => g.sizes.map((s) => s.sku)), receive);
  return (
    <>
      {groups.length === 0 ? <p className="max-w-3xl rounded-xl border bg-card px-5 py-6 text-sm">Every active size has had stock.</p> : null}
      <div className="grid max-w-6xl items-start gap-5 lg:grid-cols-2">
        {groups.map((g) => (
          <section key={g.productId} aria-labelledby={`p-${g.productId}`} className="min-w-0 rounded-xl border bg-card">
            <h2 id={`p-${g.productId}`} lang={g.lang} className="px-5 py-1.5 text-[0.9375rem] font-semibold break-words">
              <Link href={`/admin/products/${g.productId}/variants`} className="flex min-h-11 items-center text-foreground no-underline hover:underline">
                {g.title}
              </Link>
            </h2>
            <ul className="divide-y border-t">
              {g.sizes.map((s) => (
                <li key={s.variantId} className="flex items-center justify-between gap-3 px-5 py-2.5">
                  <span className="min-w-0 text-sm">
                    <span className="block font-medium break-words">{sizeLabel(s)}</span>
                    <span className="block font-mono text-xs break-all text-muted-foreground">{s.sku}</span>
                  </span>
                  {unconfirmed.includes(s.sku) ? (
                    <span className="ml-auto">
                      <Badge tone="warning">Not confirmed</Badge>
                    </span>
                  ) : null}
                  <Button type="button" size="sm" variant="outline" aria-label={`${unconfirmed.includes(s.sku) ? "Check the receipt for" : "Receive stock for"} ${g.title}, ${sizeLabel(s)}`} onClick={() => setReceive({ sku: s.sku, label: sizeLabel(s), product: g.title, productLang: g.lang, onHand: 0, first: true })}>
                    {unconfirmed.includes(s.sku) ? <RefreshCw aria-hidden="true" /> : <PackagePlus aria-hidden="true" />}
                    {unconfirmed.includes(s.sku) ? "Check" : "Receive"}
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <ReceiveSheet target={receive} userId={userId} onClose={() => setReceive(null)} />
    </>
  );
}
