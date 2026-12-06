"use client";

import { ArrowLeft, ArrowRight, CircleAlert, ImagePlus, Star, Trash2, Upload } from "lucide-react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { showSaved } from "@/components/ui/sonner";
import type { FormState } from "../../actions";
import { ActionForm, Checkbox, Field } from "../../_components/action-form";
import { FilePicker, UploadButton } from "../../_components/file-picker";
import { useUnsaved } from "../../_components/unsaved";
import { describePhotoAction, movePhotoAction, removePhotoAction } from "../../content-actions";
import { useSheetSide } from "./receive-sheet";

export type GalleryPhoto = { id: string; altEn: string | null; altBn: string | null };
type Product = { productId: string; version: number };
type Direction = "up" | "down" | "first";

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const LOST = "The server could not be reached, so there was no answer. Press it again: if the first attempt was saved, it is not saved twice.";

const missingText = (p: GalleryPhoto) => (p.altEn && p.altBn ? null : p.altEn ? "Bangla missing" : p.altBn ? "English missing" : "Not described");

/**
 * A product's photos in customer order. Each tile has only its order and Edit; describing, replacing and removing happen in a
 * panel for one photo at a time. Photos come from the signed-in media route (private storage); every change is checked on the
 * server against the product version this page was loaded with.
 */
export function PhotoGallery({ productId, version, photos, editable, canStore, sizeHint }: Product & { photos: GalleryPhoto[]; editable: boolean; canStore: boolean; sizeHint: string }) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [moving, startMove] = useTransition();
  const attempt = useRef({ request: "", key: "" });
  const focusAfter = useRef<{ id: string; direction: Direction } | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const index = photos.findIndex((p) => p.id === open);
  const order = photos.map((p) => p.id).join();

  // A moved tile keeps the focus on its own button, or on the other one when it has reached the end.
  useEffect(() => {
    const target = focusAfter.current;
    focusAfter.current = null;
    const tile = target && list.current?.querySelector(`[data-photo="${target.id}"]`);
    const buttons = tile ? [...tile.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")] : [];
    (buttons.find((b) => b.dataset.move === target?.direction) ?? buttons[0])?.focus();
  }, [order]);

  function move(photo: GalleryPhoto, direction: Direction) {
    if (moving) return;
    setError(null);
    // The same press after a lost answer is the same request: it carries the same key and moves the photo once.
    const request = `${photo.id}:${direction}:${version}`;
    if (attempt.current.request !== request) attempt.current = { request, key: crypto.randomUUID() };
    const form = new FormData();
    for (const [name, value] of Object.entries({ idempotencyKey: attempt.current.key, productId, version: String(version), mediaId: photo.id, direction })) form.set(name, value);
    startMove(async () => {
      try {
        const answer = await movePhotoAction(form);
        if (answer.error) return setError(answer.error);
        const from = photos.indexOf(photo);
        const to = direction === "first" ? 0 : from + (direction === "up" ? -1 : 1);
        focusAfter.current = { id: photo.id, direction };
        setOpen(null);
        showSaved(to === 0 ? "This is the main photo now" : `Photo moved to place ${to + 1} of ${photos.length}`);
        router.refresh();
      } catch (e) {
        unstable_rethrow(e);
        setError(LOST);
      }
    });
  }

  return (
    <>
      {error ? (
        <p role="alert" className="flex gap-2 rounded-lg border border-[#efc6bd] bg-destructive-soft px-4 py-3 text-sm font-semibold text-destructive">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      ) : null}
      <ol ref={list} aria-label="Photos in order" aria-busy={moving} className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] sm:gap-4">
        {photos.map((p, i) => {
          const missing = missingText(p);
          return (
            <li key={p.id} data-testid={`photo-${i}`} data-photo={p.id} className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card">
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/admin/media/${p.id}?w=640`} alt={p.altEn ?? `Photo ${i + 1} (no English description yet)`} className="aspect-[4/5] w-full bg-muted object-cover" />
                <span className="absolute top-2 left-2">
                  <Badge tone={i === 0 ? "neutral" : "outline"} className={i === 0 ? "bg-primary text-primary-foreground" : "text-foreground"}>
                    {i === 0 ? "Main photo" : i + 1}
                  </Badge>
                </span>
              </div>
              <div className="flex flex-1 flex-col gap-2 p-2.5">
                <p className="line-clamp-2 min-h-9 text-xs leading-[1.125rem]">{missing ? <Badge tone="warning">{missing}</Badge> : <span className="text-muted-foreground">{p.altEn}</span>}</p>
                <div className="mt-auto flex items-center justify-between gap-1">
                  {editable && photos.length > 1 ? (
                    <span className="-ml-1 flex">
                      <Button type="button" variant="ghost" size="icon-sm" data-move="up" disabled={i === 0} aria-disabled={moving || undefined} aria-label={`Move photo ${i + 1} earlier`} onClick={() => move(p, "up")}>
                        <ArrowLeft aria-hidden="true" />
                      </Button>
                      <Button type="button" variant="ghost" size="icon-sm" data-move="down" disabled={i === photos.length - 1} aria-disabled={moving || undefined} aria-label={`Move photo ${i + 1} later`} onClick={() => move(p, "down")}>
                        <ArrowRight aria-hidden="true" />
                      </Button>
                    </span>
                  ) : null}
                  <Button type="button" variant="outline" size="sm" className="ml-auto" aria-label={`${editable ? "Edit" : "View"} photo ${i + 1}`} onClick={() => setOpen(p.id)}>
                    {editable ? "Edit" : "View"}
                  </Button>
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      <PhotoSheet open={index >= 0} title={index === 0 ? "Main photo" : `Photo ${index + 1} of ${photos.length}`} note={editable ? "Descriptions, replacing and removing" : "What the photo shows"} onClose={() => setOpen(null)}>
        {(close) =>
          index >= 0 ? (
            <EditPhoto
              key={open}
              productId={productId}
              version={version}
              photo={photos[index]}
              number={index + 1}
              editable={editable}
              canStore={canStore}
              sizeHint={sizeHint}
              onFirst={index > 0 ? () => move(photos[index], "first") : null}
              onDone={(message) => {
                close();
                showSaved(message);
                router.refresh();
              }}
            />
          ) : null
        }
      </PhotoSheet>
    </>
  );
}

/** A panel from the right (from below on a phone) that asks before closing over something typed or chosen. */
function PhotoSheet({ open, title, note, onClose, children }: { open: boolean; title: string; note: string; onClose: () => void; children: (close: () => void) => React.ReactNode }) {
  const side = useSheetSide();
  const [dirty, setDirty] = useState(false);
  const [asking, setAsking] = useState(false);
  const form = useRef<HTMLFormElement | null>(null);
  useUnsaved(open && dirty, form);
  const close = () => {
    setDirty(false);
    setAsking(false);
    onClose();
  };
  const changed = (event: React.SyntheticEvent) => {
    const owner = event.target instanceof Element ? event.target.closest("form") : null;
    if (!owner) return;
    form.current = owner;
    setDirty(true);
  };
  return (
    <Sheet open={open} onOpenChange={(next) => !next && (dirty ? setAsking(true) : close())}>
      <SheetContent
        side={side}
        onOpenAutoFocus={(event) => {
          // On a phone the first field would open the keyboard over the photo: the panel itself takes the focus.
          if (side !== "bottom") return;
          event.preventDefault();
          (event.currentTarget as HTMLElement).focus();
        }}
      >
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>{note}</SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-6">
          <div onInput={changed} onChange={changed}>
            {children(close)}
          </div>
        </SheetBody>
        <AlertDialog open={asking} onOpenChange={setAsking}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Close without saving?</AlertDialogTitle>
              <AlertDialogDescription>What you typed or chose here has not been saved.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep editing</AlertDialogCancel>
              <AlertDialogAction destructive onClick={close}>
                Discard changes
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SheetContent>
    </Sheet>
  );
}

function EditPhoto({
  productId,
  version,
  photo,
  number,
  editable,
  canStore,
  sizeHint,
  onFirst,
  onDone,
}: Product & { photo: GalleryPhoto; number: number; editable: boolean; canStore: boolean; sizeHint: string; onFirst: (() => void) | null; onDone: (message: string) => void }) {
  // One key per opening and form, the same on every press: a retry after a lost answer is the same change.
  const [keys] = useState(() => ({ describe: crypto.randomUUID(), remove: crypto.randomUUID() }));
  const ref = { productId, version: String(version), mediaId: photo.id };
  const then = (action: (state: FormState, form: FormData) => Promise<FormState>, message: string) => async (state: FormState, form: FormData) => {
    const answer = await action(state, form);
    if (!answer.error) onDone(message);
    return answer;
  };
  return (
    <div className="space-y-6">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/admin/media/${photo.id}?w=640`} alt={photo.altEn ?? `Photo ${number} (no English description yet)`} className="max-h-72 w-full rounded-lg border bg-muted object-contain" />
      {editable ? (
        <>
          <ActionForm action={then(describePhotoAction, "Photo descriptions saved.")} idempotencyKey={keys.describe} hidden={ref} submitLabel="Save descriptions">
            <Field name="altEn" label="What the photo shows (English)" maxLength={300} defaultValue={photo.altEn ?? ""} wide />
            <Field name="altBn" label="What the photo shows (Bangla)" maxLength={300} lang="bn" defaultValue={photo.altBn ?? ""} wide />
          </ActionForm>
          {onFirst ? (
            <div className="border-t pt-5">
              <Button type="button" variant="outline" onClick={onFirst}>
                <Star aria-hidden="true" />
                Make this the main photo
              </Button>
            </div>
          ) : null}
          {canStore ? (
            <section aria-labelledby="replace-photo" className="space-y-3 border-t pt-5">
              <h3 id="replace-photo" className="text-sm font-semibold">
                Replace the file
              </h3>
              <p className="text-[0.8125rem] text-muted-foreground">The new photo takes this place and keeps the descriptions. The old file is deleted.</p>
              <UploadForm productId={productId} version={version} replaceMediaId={photo.id} label="New photo" sizeHint={sizeHint} />
            </section>
          ) : null}
          <section aria-labelledby="remove-photo" className="space-y-3 border-t pt-5">
            <h3 id="remove-photo" className="flex items-center gap-1.5 text-sm font-semibold">
              <Trash2 aria-hidden="true" className="size-4 text-muted-foreground" />
              Remove
            </h3>
            <ActionForm
              action={then(removePhotoAction, "Photo removed and its stored file deleted.")}
              idempotencyKey={keys.remove}
              hidden={ref}
              submitLabel={`Remove photo ${number}`}
              variant="secondary"
              danger
              confirm="Remove this photo? Its stored file is deleted and cannot be brought back here. Keep your own original."
            >
              <Checkbox name="confirmRemove" label={`Yes, remove photo ${number} and delete its stored file`} />
            </ActionForm>
          </section>
        </>
      ) : (
        <dl className="space-y-3 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">English</dt>
            <dd>{photo.altEn ?? "Not described"}</dd>
          </div>
          <div>
            <dt lang="bn" className="text-xs text-muted-foreground">
              বাংলা
            </dt>
            <dd lang={photo.altBn ? "bn" : undefined}>{photo.altBn ?? "Not described"}</dd>
          </div>
        </dl>
      )}
    </div>
  );
}

/** Add photo: one file at a time, described, in a panel. */
export function AddPhoto({ productId, version, sizeHint, first }: Product & { sizeHint: string; first: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        <ImagePlus aria-hidden="true" />
        {first ? "Add the main photo" : "Add photo"}
      </Button>
      <PhotoSheet open={open} title={first ? "Add the main photo" : "Add a photo"} note="One photo at a time" onClose={() => setOpen(false)}>
        {() => <UploadForm productId={productId} version={version} label="Photo" sizeHint={sizeHint} />}
      </PhotoSheet>
    </>
  );
}

/** A plain multipart form to the upload route, which checks the file again, removes its metadata and keeps it in private storage. */
function UploadForm({ productId, version, replaceMediaId, label, sizeHint }: Product & { replaceMediaId?: string; label: string; sizeHint: string }) {
  const [key] = useState(() => crypto.randomUUID());
  return (
    <form method="post" action={`/admin/products/${productId}/photos/upload`} encType="multipart/form-data" className="space-y-4">
      <input type="hidden" name="idempotencyKey" value={key} />
      <input type="hidden" name="version" value={String(version)} />
      {replaceMediaId ? <input type="hidden" name="replaceMediaId" value={replaceMediaId} /> : null}
      <div className="of">
        <FilePicker name="image" label={label} hint={sizeHint} accept={PHOTO_TYPES.join(",")} types={PHOTO_TYPES} maxBytes={10 * 1024 * 1024} preview required />
      </div>
      {replaceMediaId ? null : (
        <>
          <Field name="altEn" label="What the photo shows (English)" maxLength={300} wide />
          <Field name="altBn" label="What the photo shows (Bangla)" maxLength={300} lang="bn" wide />
        </>
      )}
      <UploadButton label={replaceMediaId ? "Replace photo" : "Upload photo"} busyLabel="Uploading…" className={buttonVariants({ variant: replaceMediaId ? "outline" : "default" })} />
      <p className="flex gap-1.5 text-xs text-muted-foreground">
        <Upload aria-hidden="true" className="mt-px size-3.5 shrink-0" />
        Your own photos of this product only. Location and camera details are removed. Keep your original.
      </p>
    </form>
  );
}
