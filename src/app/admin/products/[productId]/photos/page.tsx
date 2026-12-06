import { roleHasPermission } from "@/modules/auth/permissions";
import { IMAGE_BOUNDS, IMAGE_PROBLEMS, type ImageProblem } from "@/modules/media/images";
import { MAX_PRODUCT_PHOTOS } from "@/modules/media/service";
import { configuredMediaStore } from "@/modules/media/provider";
import { noticeFor } from "../../../_components/shell";
import { NotEditable } from "../../_components/not-editable";
import { AddPhoto, PhotoGallery } from "../../_components/photo-gallery";
import { ProductWorkspace, SectionHeading, Surface } from "../../_components/product-workspace";
import { loadProduct } from "../../_lib/workspace";
import { requireAdmin } from "../../../_lib/session";

export const metadata = { title: "Photos · Admin" };

type Props = { params: Promise<{ productId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const UPLOAD_ERRORS: Record<string, string> = {
  ...Object.fromEntries((Object.keys(IMAGE_PROBLEMS) as ImageProblem[]).map((k) => [k, `The photo ${IMAGE_PROBLEMS[k]}. Nothing was saved.`])),
  conflict: "The product changed after you loaded this page (another tab?). Nothing was saved: check the photos below and try again.",
  archived: "This product is archived, so its photos cannot change.",
  missing: "That photo no longer exists. Nothing was saved.",
  storage: "Photo storage is not set up on this server (MEDIA_STORAGE_DIR). Nothing was saved; see the runbook.",
  resubmitted: "This form was already sent with a different file. Reload the page to upload another photo.",
  invalid: "The upload could not be read. Nothing was saved.",
  failed: "Something went wrong and nothing was saved. Please try again.",
};

const SIZE_HINT = `JPEG, PNG or WebP, up to 10 MB, ${IMAGE_BOUNDS.minSide} to ${IMAGE_BOUNDS.maxSide} pixels on each side.`;

export default async function PhotosPage({ params, searchParams }: Props) {
  const principal = await requireAdmin("catalog:read", "stock:read");
  const { productId } = await params;
  const w = await loadProduct(productId);
  const { product } = w;
  const { done, error } = await searchParams;
  // The configured provider's store (the local folder or the private Supabase bucket), the same one uploads use.
  const storage = configuredMediaStore(process.env, process.cwd());
  const editable = product.status === "draft" && roleHasPermission(principal.role, "catalog:write");
  const canAdd = editable && storage.ok && product.media.length < MAX_PRODUCT_PHOTOS;
  const problem = typeof error === "string" ? (UPLOAD_ERRORS[error] ?? UPLOAD_ERRORS.failed) : null;
  const add = canAdd ? <AddPhoto productId={product.id} version={product.version} sizeHint={SIZE_HINT} first={product.media.length === 0} /> : null;

  return (
    <ProductWorkspace w={w} section="photos" principal={principal} notice={noticeFor(done)}>
      <SectionHeading title="Photos" note={product.media.length ? `${product.media.length} of at most ${MAX_PRODUCT_PHOTOS}. Customers see them in this order.` : undefined}>
        {product.media.length ? add : null}
      </SectionHeading>
      {problem ? (
        <p role="alert" className="rounded-lg border border-[#efc6bd] bg-destructive-soft px-4 py-3 text-sm font-semibold text-destructive">
          {problem}
        </p>
      ) : null}
      {!storage.ok ? (
        <p role="status" className="rounded-lg bg-warning-soft px-4 py-3 text-sm text-warning">
          Photos cannot be stored or shown on this server: {storage.problem} Product photos are kept outside the project, in a folder you choose or a private storage bucket (runbook, Product photos).
        </p>
      ) : null}
      {product.status !== "draft" ? <NotEditable product={product} what="its photos" /> : null}

      {product.media.length ? (
        <PhotoGallery
          productId={product.id}
          version={product.version}
          photos={product.media.map(({ id, altEn, altBn }) => ({ id, altEn, altBn }))}
          editable={editable}
          canStore={storage.ok}
          sizeHint={SIZE_HINT}
        />
      ) : (
        <Surface className="flex flex-col items-center gap-3 border-dashed px-5 py-12 text-center text-sm text-muted-foreground">
          <p>No photos yet</p>
          {add}
        </Surface>
      )}
    </ProductWorkspace>
  );
}
