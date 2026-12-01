import { randomUUID } from "node:crypto";
import { ArrowDown, ArrowUp, ChevronDown, Star } from "lucide-react";
import { roleHasPermission } from "@/modules/auth/permissions";
import { IMAGE_BOUNDS, IMAGE_PROBLEMS, type ImageProblem } from "@/modules/media/images";
import { MAX_PRODUCT_PHOTOS } from "@/modules/media/service";
import { configuredMediaStore } from "@/modules/media/provider";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { ActionForm, Checkbox, Field } from "../../../_components/action-form";
import { FilePicker, UploadButton } from "../../../_components/file-picker";
import { noticeFor } from "../../../_components/shell";
import { NotEditable } from "../../_components/not-editable";
import { ProductWorkspace, SectionHeading, Surface, SurfaceHead } from "../../_components/product-workspace";
import { UnsavedForm } from "../../_components/unsaved-form";
import { loadProduct } from "../../_lib/workspace";
import { describePhotoAction, movePhotoAction, removePhotoAction } from "../../../content-actions";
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

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const ICON = { "aria-hidden": true, className: "size-4" } as const;

/** A plain multipart form to the upload route (works without JavaScript; the server renders the key). */
function UploadForm({ productId, version, replaceMediaId, label }: { productId: string; version: number; replaceMediaId?: string; label: string }) {
  return (
    <form method="post" action={`/admin/products/${productId}/photos/upload`} encType="multipart/form-data" className="space-y-4">
      <input type="hidden" name="idempotencyKey" value={randomUUID()} />
      <input type="hidden" name="version" value={String(version)} />
      {replaceMediaId ? <input type="hidden" name="replaceMediaId" value={replaceMediaId} /> : null}
      <div className="of">
        <FilePicker
          name="image"
          label={label}
          hint={`JPEG, PNG or WebP, up to 10 MB, ${IMAGE_BOUNDS.minSide} to ${IMAGE_BOUNDS.maxSide} pixels on each side.`}
          accept={PHOTO_TYPES.join(",")}
          types={PHOTO_TYPES}
          maxBytes={10 * 1024 * 1024}
          preview
          required
        />
      </div>
      {replaceMediaId ? null : (
        <div className="grid gap-4 md:grid-cols-2">
          <Field name="altEn" label="What the photo shows (English)" maxLength={300} wide />
          <Field name="altBn" label="What the photo shows (Bangla)" maxLength={300} lang="bn" wide />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <UploadButton label={replaceMediaId ? "Replace photo" : "Upload photo"} busyLabel="Uploading…" className={buttonVariants({ variant: replaceMediaId ? "outline" : "default" })} />
        <p className="min-w-0 flex-1 basis-60 text-xs text-muted-foreground">Your own photos of this product only. Location and camera details are removed. Keep your original.</p>
      </div>
    </form>
  );
}

export default async function PhotosPage({ params, searchParams }: Props) {
  const principal = await requireAdmin("catalog:read", "stock:read");
  const { productId } = await params;
  const w = await loadProduct(productId);
  const { product } = w;
  const { done, error } = await searchParams;
  // The configured provider's store (the local folder or the private Supabase bucket), the same one uploads use.
  const storage = configuredMediaStore(process.env, process.cwd());
  const editable = product.status === "draft" && roleHasPermission(principal.role, "catalog:write");
  const ref = { productId: product.id, version: String(product.version) };
  const problem = typeof error === "string" ? (UPLOAD_ERRORS[error] ?? UPLOAD_ERRORS.failed) : null;
  const move = (mediaId: string, direction: "first" | "up" | "down", label: string, icon: React.ReactNode) => (
    <ActionForm action={movePhotoAction} idempotencyKey={randomUUID()} hidden={{ ...ref, mediaId, direction }} submitLabel={label} icon={icon} compact />
  );

  return (
    <ProductWorkspace w={w} section="photos" principal={principal} notice={noticeFor(done)}>
      <SectionHeading title="Photos" note={`${product.media.length} of at most ${MAX_PRODUCT_PHOTOS}. Customers see them in this order.`} />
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

      {/* One form at a time: what is typed in one is asked about before another is sent. Saved values make it fresh again. */}
      <UnsavedForm key={product.version} className="space-y-5">
        {product.media.length ? (
          <ol className="space-y-3" aria-label="Photos in order">
            {product.media.map((m, i) => (
              <li key={m.id} className="rounded-xl border bg-card p-3 sm:p-4" data-testid={`photo-${i}`}>
                <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-4 gap-y-3 sm:grid-cols-[8rem_minmax(0,1fr)] sm:grid-rows-[auto_1fr]">
                  <div className="sm:row-span-2">
                    {/* Private photos come from the signed-in media route; Next.js image optimisation would fetch them without the session. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/admin/media/${m.id}?w=640`} alt={m.altEn ?? `Photo ${i + 1} (no English description yet)`} className="aspect-[4/5] w-full rounded-lg border bg-muted object-cover" />
                  </div>
                  <div className="min-w-0 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                        {i === 0 ? "1 · Main photo" : `Photo ${i + 1}`}
                        {m.altEn && m.altBn ? null : <Badge tone="warning">{m.altEn ? "Bangla description missing" : m.altBn ? "English description missing" : "Not described"}</Badge>}
                      </p>
                      {editable && product.media.length > 1 ? (
                        <span className="flex gap-1">
                          {i > 0 ? move(m.id, "first", `Show photo ${i + 1} first`, <Star {...ICON} />) : null}
                          {i > 0 ? move(m.id, "up", `Move photo ${i + 1} up`, <ArrowUp {...ICON} />) : null}
                          {i < product.media.length - 1 ? move(m.id, "down", `Move photo ${i + 1} down`, <ArrowDown {...ICON} />) : null}
                        </span>
                      ) : null}
                    </div>
                    {editable ? null : (
                      <dl className="space-y-1 text-sm">
                        <dt className="sr-only">What the photo shows</dt>
                        <dd>{m.altEn ?? <span className="text-muted-foreground">Not described in English</span>}</dd>
                        <dd lang={m.altBn ? "bn" : undefined}>{m.altBn ?? <span className="text-muted-foreground">Not described in Bangla</span>}</dd>
                      </dl>
                    )}
                  </div>
                  {editable ? (
                    <div className="col-span-2 min-w-0 space-y-3 sm:col-span-1 sm:col-start-2">
                      <ActionForm action={describePhotoAction} idempotencyKey={randomUUID()} hidden={{ ...ref, mediaId: m.id }} submitLabel="Save descriptions" variant="secondary">
                        <div className="grid gap-3 md:grid-cols-2">
                          <Field name="altEn" label="What the photo shows (English)" maxLength={300} defaultValue={m.altEn ?? ""} wide />
                          <Field name="altBn" label="What the photo shows (Bangla)" maxLength={300} lang="bn" defaultValue={m.altBn ?? ""} wide />
                        </div>
                      </ActionForm>
                      <details className="group">
                        <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground lg:min-h-8 [&::-webkit-details-marker]:hidden">
                          <ChevronDown aria-hidden="true" className="size-4 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" />
                          Replace or remove photo {i + 1}
                        </summary>
                        <div className="mt-2 space-y-5 rounded-lg bg-background p-4">
                          {storage.ok ? <UploadForm productId={product.id} version={product.version} replaceMediaId={m.id} label="New photo" /> : null}
                          <ActionForm
                            action={removePhotoAction}
                            idempotencyKey={randomUUID()}
                            hidden={{ ...ref, mediaId: m.id }}
                            submitLabel={`Remove photo ${i + 1}`}
                            variant="secondary"
                            danger
                            confirm="Remove this photo? Its stored file is deleted and cannot be brought back here. Keep your own original."
                          >
                            <Checkbox name="confirmRemove" label={`Yes, remove photo ${i + 1} and delete its stored file`} />
                          </ActionForm>
                        </div>
                      </details>
                    </div>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        ) : editable ? null : (
          <Surface className="px-5 py-6 text-sm text-muted-foreground">No photos</Surface>
        )}

        {editable && storage.ok && product.media.length < MAX_PRODUCT_PHOTOS ? (
          <Surface aria-labelledby="add-photo">
            <SurfaceHead id="add-photo" title={product.media.length ? "Add a photo" : "Add the main photo"} />
            <div className="px-5 pb-5">
              <UploadForm productId={product.id} version={product.version} label="Photo" />
            </div>
          </Surface>
        ) : null}
      </UnsavedForm>
    </ProductWorkspace>
  );
}
