import { randomUUID } from "node:crypto";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { getDb } from "@/db/client";
import { roleHasPermission } from "@/modules/auth/permissions";
import { UNREFERENCED_GRACE_MS, verifyMediaStore } from "@/modules/media/manifest";
import { configuredMediaStore } from "@/modules/media/provider";
import { ActionForm, Checkbox } from "../_components/action-form";
import { ActionPanel } from "../_components/panel";
import { AdminShell, Section } from "../_components/shell";
import { removeUnreferencedAction } from "../content-actions";
import { requireAdmin } from "../_lib/session";

export const metadata = { title: "Photo storage · Admin" };

const LIST_LIMIT = 50;

function Keys({ title, keys, testId }: { title: string; keys: string[]; testId: string }) {
  if (keys.length === 0) return null;
  return (
    <div data-testid={testId}>
      <h3 className="text-sm font-semibold">
        {title} ({keys.length})
      </h3>
      <ul className="mt-1 font-mono text-xs">
        {keys.slice(0, LIST_LIMIT).map((k) => (
          <li key={k}>{k}</li>
        ))}
      </ul>
      {keys.length > LIST_LIMIT ? <p className="text-xs text-gray-600">… and {keys.length - LIST_LIMIT} more (npm run media:verify lists all).</p> : null}
    </div>
  );
}

// The photo folder checked against the photo records, now (the same check as npm run media:verify). Read-only; the
// only change offered is deleting files that no record uses, after an explicit tick and only if untouched for an hour.
export default async function MediaHealthPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const principal = await requireAdmin("catalog:read");
  // Deleting unused files is for a role that edits the catalogue (the action checks again).
  const canClean = roleHasPermission(principal.role, "catalog:write");
  const { done, removed } = await searchParams;
  // The configured provider's store (the local folder or the private Supabase bucket), the same one uploads use.
  const config = configuredMediaStore(process.env, process.cwd());
  const check = config.ok ? await verifyMediaStore(getDb(), config.store) : null;
  const notice = done === "cleanup" ? `${typeof removed === "string" && /^[0-9]+$/.test(removed) ? removed : "0"} unused file(s) deleted.` : undefined;
  return (
    <AdminShell
      title="Photo storage"
      current="media"
      notice={notice}
      description="A check that every product photo still has its stored file, unchanged. Useful after restoring a backup or when a photo does not show."
    >
      {!config.ok ? (
        <p role="status" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Photos are not set up on this server: {config.problem}
        </p>
      ) : check ? (
        <>
          <Section title="Check">
            {/* The answer first, in words; the stored file names only for whoever restores files. */}
            {check.missing.length + check.changed.length === 0 ? (
              <p className="flex items-start gap-2.5 font-semibold text-green-800">
                <CheckCircle2 aria-hidden="true" size={20} className="mt-0.5 shrink-0" />
                All {check.records} product {check.records === 1 ? "photo is" : "photos are"} stored and unchanged.
              </p>
            ) : (
              <p className="flex items-start gap-2.5 font-semibold text-red-800">
                <AlertTriangle aria-hidden="true" size={20} className="mt-0.5 shrink-0" />
                {check.missing.length + check.changed.length} of {check.records} product photos cannot be shown as stored. Restore them from your photo backup (runbook, Product photos).
              </p>
            )}
            <p className="text-sm text-gray-700" data-testid="media-summary">
              {check.records} photo record{check.records === 1 ? "" : "s"}; {check.ok} match their file byte for byte.{" "}
              {check.missing.length + check.changed.length === 0 ? "No record is missing its file." : "Some records do not match their file: see below."}
            </p>
            {check.missing.length + check.changed.length + check.unreferenced.length + check.unexpected.length ? (
              <details className="text-sm">
                <summary className="inline-flex min-h-11 items-center font-medium lg:min-h-8">Show the file names</summary>
                <div className="mt-2 space-y-3">
                  <Keys title="Missing file (restore it from the photo backup)" keys={check.missing} testId="media-missing" />
                  <Keys title="File differs from its record" keys={check.changed} testId="media-changed" />
                  <Keys title="File without a record (left by an interrupted upload or removal)" keys={check.unreferenced} testId="media-unreferenced" />
                  <Keys title="Unexpected entry in the folder (not touched by this page)" keys={check.unexpected} testId="media-unexpected" />
                </div>
              </details>
            ) : null}
            <p className="text-xs text-gray-600">Photo files are not in the database backups: they have a backup of their own (runbook, Product photos).</p>
          </Section>
          {check.unreferenced.length && canClean ? (
            <ActionPanel label={`Delete ${check.unreferenced.length} unused ${check.unreferenced.length === 1 ? "file" : "files"}`} danger>
              <p className="text-sm text-gray-700">
                Deletes only files named like a photo that no record uses and that have not changed for {UNREFERENCED_GRACE_MS / 60_000} minutes, so an upload in progress is never touched. Each
                file is checked again just before it is deleted. This cannot be undone.
              </p>
              <ActionForm action={removeUnreferencedAction} idempotencyKey={randomUUID()} submitLabel="Delete unused files" variant="secondary" confirm="Delete the photo files that no record uses? This cannot be undone.">
                <Checkbox name="confirmCleanup" label="Yes, delete the files listed above that no record uses" />
              </ActionForm>
            </ActionPanel>
          ) : null}
        </>
      ) : null}
    </AdminShell>
  );
}
