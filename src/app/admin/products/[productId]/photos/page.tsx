import { randomUUID } from "node:crypto";
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { getProductWithVariants } from "@/modules/catalogue/service";
import { DomainError } from "@/modules/domain-error";
import { IMAGE_BOUNDS, IMAGE_PROBLEMS, type ImageProblem } from "@/modules/media/images";
import { MAX_PRODUCT_PHOTOS } from "@/modules/media/service";
import { configuredMediaStore } from "@/modules/media/provider";
import { ActionForm, Checkbox, Field } from "../../../_components/action-form";
import { LanguageStatus } from "../../../_components/content";
import { FilePicker, UploadButton } from "../../../_components/file-picker";
import { noticeFor, AdminShell, Section, productTitle } from "../../../_components/shell";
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

const INPUT = "of-input mt-1.5";
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** A plain multipart form to the upload route (works without JavaScript; the server renders the key). */
function UploadForm({ productId, version, replaceMediaId, label }: { productId: string; version: number; replaceMediaId?: string; label: string }) {
  const id = replaceMediaId ?? "new";
  return (
    <form method="post" action={`/admin/products/${productId}/photos/upload`} encType="multipart/form-data" className="space-y-3">
      <input type="hidden" name="idempotencyKey" value={randomUUID()} />
      <input type="hidden" name="version" value={String(version)} />
      {replaceMediaId ? <input type="hidden" name="replaceMediaId" value={replaceMediaId} /> : null}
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
      <p className="text-xs text-gray-600">
        Use only your own photos of this product. The location and camera details in the file are removed; the photo is stored at most {IMAGE_BOUNDS.storedMaxSide} pixels wide or
        high. Keep your original.
      </p>
      {replaceMediaId ? null : (
        <>
          <div>
            <label htmlFor={`alt-en-${id}`} className="block text-sm font-semibold">What the photo shows (English)</label>
            <input id={`alt-en-${id}`} name="altEn" maxLength={300} className={INPUT} />
          </div>
          <div>
            <label htmlFor={`alt-bn-${id}`} className="block text-sm font-semibold">What the photo shows (Bangla)</label>
            <input id={`alt-bn-${id}`} name="altBn" maxLength={300} lang="bn" className={INPUT} />
          </div>
        </>
      )}
      <UploadButton label={replaceMediaId ? "Replace photo" : "Upload photo"} busyLabel="Uploading…" />
    </form>
  );
}

export default async function PhotosPage({ params, searchParams }: Props) {
  await requireAdmin("catalog:read");
  const { productId } = await params;
  const product = await getProductWithVariants(getDb(), productId).catch((error: unknown) => {
    if (error instanceof DomainError && (error.code === "PRODUCT_NOT_FOUND" || error.code === "INVALID_INPUT")) notFound();
    throw error;
  });
  const { done, error } = await searchParams;
  // The configured provider's store (the local folder or the private Supabase bucket), the same one uploads use.
  const storage = configuredMediaStore(process.env, process.cwd());
  const draft = product.status === "draft";
  const { title, lang } = productTitle(product);
  const back = `/admin/products/${product.id}`;
  const crumbs = [
    { href: "/admin", label: "Products" },
    { href: back, label: title, lang },
  ];
  const ref = { productId: product.id, version: String(product.version) };
  const problem = typeof error === "string" ? (UPLOAD_ERRORS[error] ?? UPLOAD_ERRORS.failed) : null;

  return (
    <AdminShell
      title="Photos"
      breadcrumbs={crumbs}
      notice={noticeFor(done)}
      wide
      description={`The order here is the order customers see. ${product.media.length} of at most ${MAX_PRODUCT_PHOTOS} photos.`}
      actions={
        <Link href={back} className="of-btn of-btn-line">
          Back to the product
        </Link>
      }
    >
      {problem ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
          {problem}
        </p>
      ) : null}
      {!storage.ok ? (
        <p role="status" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Photos cannot be stored or shown on this server: {storage.problem} Product photos are kept outside the project, in a folder you choose or a private storage bucket (runbook, Product photos).
        </p>
      ) : null}
      {!draft ? <p className="text-sm text-gray-700">This product is {product.status}, so its photos cannot change.</p> : null}

      <div className="of-split" style={{ "--side-rows": 1 } as React.CSSProperties}>
        <Section title={`Photos (${product.media.length} of at most ${MAX_PRODUCT_PHOTOS})`}>
          {product.media.length === 0 ? <p className="text-sm text-gray-700">No photos yet. The first photo is the one lists and the shop show first.</p> : null}
          <ol className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Photos in order">
            {product.media.map((m, i) => (
              <li key={m.id} className="flex flex-col overflow-hidden rounded-2xl border border-gray-300 bg-white" data-testid={`photo-${i}`}>
                <div className="relative bg-[var(--color-sf-mist)]">
                  {/* Private photos come from the Owner-only media route; Next.js image optimisation would fetch them without the session. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/admin/media/${m.id}?w=640`} alt={m.altEn ?? `Photo ${i + 1} (no English description yet)`} className="aspect-[4/5] w-full object-cover" />
                  <span className="absolute top-2 left-2 rounded-lg bg-white/95 px-2 py-0.5 text-sm font-semibold shadow-sm">{i === 0 ? "1 · Main photo" : i + 1}</span>
                </div>
                <div className="flex flex-1 flex-col gap-3 p-3">
                  <div className="space-y-1 text-sm">
                    <LanguageStatus en={m.altEn} bn={m.altBn} />
                    <p className="text-xs text-gray-600">
                      {m.contentType.replace("image/", "").toUpperCase()}, {m.width} × {m.height} px, {Math.ceil(m.byteSize / 1024)} KB
                    </p>
                  </div>
                  {draft ? (
                    <>
                      {/* Order: always visible, one press each (no dragging needed; works with a keyboard and on a phone). */}
                      <div className="flex flex-wrap gap-2">
                        {i > 0 ? (
                          <>
                            <ActionForm action={movePhotoAction} idempotencyKey={randomUUID()} hidden={{ ...ref, mediaId: m.id, direction: "first" }} submitLabel={`Show photo ${i + 1} first`} variant="secondary" compact />
                            <ActionForm action={movePhotoAction} idempotencyKey={randomUUID()} hidden={{ ...ref, mediaId: m.id, direction: "up" }} submitLabel={`Move photo ${i + 1} up`} variant="secondary" compact />
                          </>
                        ) : null}
                        {i < product.media.length - 1 ? (
                          <ActionForm action={movePhotoAction} idempotencyKey={randomUUID()} hidden={{ ...ref, mediaId: m.id, direction: "down" }} submitLabel={`Move photo ${i + 1} down`} variant="secondary" compact />
                        ) : null}
                      </div>
                      <details className="of-panel mt-auto">
                        <summary>
                          Edit photo {i + 1}
                          <ChevronDown aria-hidden="true" size={16} />
                        </summary>
                        <div className="of-panel-body space-y-5">
                          <ActionForm action={describePhotoAction} idempotencyKey={randomUUID()} hidden={{ ...ref, mediaId: m.id }} submitLabel="Save descriptions" variant="secondary">
                            <Field name="altEn" label="What the photo shows (English)" maxLength={300} defaultValue={m.altEn ?? ""} />
                            <Field name="altBn" label="What the photo shows (Bangla)" maxLength={300} lang="bn" defaultValue={m.altBn ?? ""} />
                          </ActionForm>
                          {storage.ok ? (
                            <div className="space-y-2 border-t border-gray-200 pt-4">
                              <h3 className="text-sm font-bold">Replace photo {i + 1}</h3>
                              <UploadForm productId={product.id} version={product.version} replaceMediaId={m.id} label="New photo" />
                            </div>
                          ) : null}
                          <div className="space-y-2 border-t border-gray-200 pt-4">
                            <h3 className="text-sm font-bold text-red-800">Remove photo {i + 1}</h3>
                            <ActionForm
                              action={removePhotoAction}
                              idempotencyKey={randomUUID()}
                              hidden={{ ...ref, mediaId: m.id }}
                              submitLabel={`Remove photo ${i + 1}`}
                              variant="secondary"
                              confirm="Remove this photo? Its stored file is deleted and cannot be brought back here. Keep your own original."
                            >
                              <Checkbox name="confirmRemove" label={`Yes, remove photo ${i + 1} and delete its stored file`} />
                            </ActionForm>
                          </div>
                        </div>
                      </details>
                    </>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        </Section>

        {draft && storage.ok && product.media.length < MAX_PRODUCT_PHOTOS ? (
          <div className="of-side">
            <Section title="Add a photo">
              <UploadForm productId={product.id} version={product.version} label="Photo" />
            </Section>
          </div>
        ) : null}
      </div>
    </AdminShell>
  );
}
