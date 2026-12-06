import Link from "next/link";
import { sectionHref } from "../_lib/workspace";

/** Why a section shows no form: only a draft is edited. */
export function NotEditable({ product, what }: { product: { id: string; status: string }; what: string }) {
  return (
    <p role="status" className="rounded-xl border bg-card px-5 py-4 text-sm">
      This product is {product.status}, so {what} cannot be changed.{" "}
      {product.status === "published" ? (
        <>
          Withdraw it first in{" "}
          <Link href={sectionHref(product.id, "publish")} className="font-semibold underline">
            Review and publish
          </Link>
          .
        </>
      ) : null}
    </p>
  );
}
