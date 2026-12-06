"use client";

import { Archive, ExternalLink, Eye, MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { FormState } from "../../actions";
import { ActionForm } from "../../_components/action-form";

/**
 * The product's less frequent actions behind "More": open it in the shop, and archive it. Archiving asks in a dialog that
 * says what happens (nothing is deleted; it cannot be undone here); the dialog's button sends the archive itself.
 */
export function ProductMenu({
  productId,
  shopHref,
  previewHref,
  archive,
}: {
  productId: string;
  shopHref: string | null;
  /** The private preview, when the page has no room for its own Preview button. */
  previewHref: string | null;
  archive: { action: (state: FormState, form: FormData) => Promise<FormState>; idempotencyKey: string } | null;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" aria-label="More actions for this product">
            <MoreHorizontal aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-56">
          {shopHref ? (
            <DropdownMenuItem asChild>
              <Link href={shopHref}>
                <ExternalLink aria-hidden="true" />
                Open in the shop
              </Link>
            </DropdownMenuItem>
          ) : null}
          {previewHref ? (
            <DropdownMenuItem asChild>
              <Link href={previewHref}>
                <Eye aria-hidden="true" />
                Preview
              </Link>
            </DropdownMenuItem>
          ) : null}
          {(shopHref || previewHref) && archive ? <DropdownMenuSeparator /> : null}
          {archive ? (
            <DropdownMenuItem variant="destructive" onSelect={() => setAsking(true)}>
              <Archive aria-hidden="true" />
              Archive product…
            </DropdownMenuItem>
          ) : null}
          {!shopHref && !previewHref && !archive ? <DropdownMenuItem disabled>No other actions</DropdownMenuItem> : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {archive ? (
        <AlertDialog open={asking} onOpenChange={setAsking}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Archive this product?</AlertDialogTitle>
              <AlertDialogDescription>
                It keeps its variants and their stock history; nothing is deleted. But an archived product can no longer be edited, it is never shown to customers, and archiving cannot
                be undone here.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <ActionForm action={archive.action} idempotencyKey={archive.idempotencyKey} hidden={{ productId }} submitLabel="Archive product" danger secondary={<AlertDialogCancel>Keep it</AlertDialogCancel>} className="[&>div:last-child]:justify-end" />
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </>
  );
}
