import { randomUUID } from "node:crypto";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { getDb } from "@/db/client";
import { UNREFERENCED_GRACE_MS, verifyMediaStore } from "@/modules/media/manifest";
import { configuredMediaStore } from "@/modules/media/provider";
import { ActionForm, Checkbox } from "../_components/action-form";
import { FormDialog } from "../_components/form-dialog";
import { AdminShell } from "../_components/shell";
import { Panel } from "../_components/work-panel";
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
      {keys.length > LIST_LIMIT ? <p className="text-xs text-muted-foreground">… and {keys.length - LIST_LIMIT} more (npm run media:verify lists all).</p> : null}
    </div>
  );
}

// The photo folder checked against the photo records, now (the same check as npm run media:verify). Read-only; the
// only change offered is deleting files that no record uses, after an explicit tick and only if untouched for an hour.
export default async function MediaHealthPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // For the roles that edit the catalogue (its menu entry needs the same); the delete action checks again.
  await requireAdmin("catalog:write");
  const { done, removed } = await searchParams;
  // The configured provider's store (the local folder or the private Supabase bucket), the same one uploads use.
  const config = configuredMediaStore(process.env, process.cwd());
  const check = config.ok ? await verifyMediaStore(getDb(), config.store) : null;
  const notice = done === "cleanup" ? `${typeof removed === "string" && /^[0-9]+$/.test(removed) ? removed : "0"} unused file(s) deleted.` : undefined;
  const where = config.ok ? (config.provider === "supabase" ? "Private cloud storage (Supabase bucket)" : "A photo folder on this server") : null;
  const problems = check ? check.missing.length + check.changed.length : 0;
  return (
    <AdminShell
      title="Photo storage"
      current="media"
      design="new"
      notice={notice}
      description="Whether every product photo still has its stored file, unchanged, and how photos are backed up."
    >
      {!config.ok ? (
        <p role="status" className="rounded-lg bg-warning-soft px-4 py-3 text-sm text-[#5c3a14]">
          Photos are not set up on this server: {config.problem}
        </p>
      ) : null}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_24rem]">
        {check ? (
          <Panel id="check" title="Stored photos" aside={<span className="text-xs text-muted-foreground">Checked now, on opening this page</span>}>
            <div className="space-y-4 border-t px-5 py-4">
              {/* The answer first, in words; the stored file names only for whoever restores files. */}
              {problems === 0 ? (
                <p className="flex items-start gap-2.5 font-semibold text-success">
                  <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
                  All {check.records} product {check.records === 1 ? "photo is" : "photos are"} stored and unchanged.
                </p>
              ) : (
                <p className="flex items-start gap-2.5 font-semibold text-destructive">
                  <AlertTriangle aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
                  {problems} of {check.records} product photos cannot be shown as stored. Restore them from your photo backup.
                </p>
              )}
              <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-4">
                {(
                  [
                    ["Photo records", check.records],
                    ["Match their file", check.ok],
                    ["Missing or changed", problems],
                    ["Files without a record", check.unreferenced.length],
                  ] as const
                ).map(([term, value]) => (
                  <div key={term} className="bg-card px-4 py-3">
                    <dt className="text-xs text-muted-foreground">{term}</dt>
                    <dd className="text-xl font-semibold tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-sm text-muted-foreground" data-testid="media-summary">
                {check.records} photo record{check.records === 1 ? "" : "s"}; {check.ok} match their file byte for byte.{" "}
                {problems === 0 ? "No record is missing its file." : "Some records do not match their file: see below."}
              </p>
              {problems + check.unreferenced.length + check.unexpected.length ? (
                <details className="text-sm">
                  <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium lg:min-h-8">Show the file names</summary>
                  <div className="mt-2 space-y-3">
                    <Keys title="Missing file (restore it from the photo backup)" keys={check.missing} testId="media-missing" />
                    <Keys title="File differs from its record" keys={check.changed} testId="media-changed" />
                    <Keys title="File without a record (left by an interrupted upload or removal)" keys={check.unreferenced} testId="media-unreferenced" />
                    <Keys title="Unexpected entry in the folder (not touched by this page)" keys={check.unexpected} testId="media-unexpected" />
                  </div>
                </details>
              ) : null}
              {check.unreferenced.length ? (
                <div className="border-t pt-4">
                  <FormDialog
                    label={`Delete ${check.unreferenced.length} unused ${check.unreferenced.length === 1 ? "file" : "files"}`}
                    variant="destructive-outline"
                    size="sm"
                    description={`Deletes only files named like a photo that no record uses and that have not changed for ${UNREFERENCED_GRACE_MS / 60_000} minutes, so an upload in progress is never touched. Each file is checked again just before it is deleted. This cannot be undone.`}
                  >
                    <ActionForm action={removeUnreferencedAction} idempotencyKey={randomUUID()} submitLabel="Delete unused files" variant="secondary" danger confirm="Delete the photo files that no record uses? This cannot be undone.">
                      <Checkbox name="confirmCleanup" label="Yes, delete the files that no record uses" />
                    </ActionForm>
                  </FormDialog>
                </div>
              ) : null}
            </div>
          </Panel>
        ) : null}

        <div className="space-y-5">
          <Panel id="where" title="Where photos are kept">
            <dl className="space-y-2 border-t px-5 py-4 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Storage</dt>
                <dd>{where ?? "Not set up"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">In the database backups</dt>
                <dd>No: photos have a backup of their own.</dd>
              </div>
            </dl>
          </Panel>
          <Panel id="backups" title="Photo backups">
            <div className="space-y-3 border-t px-5 py-4 text-sm">
              <p className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">Last known backup</span>
                <Badge tone="neutral">Not recorded here</Badge>
              </p>
              <p className="text-muted-foreground">
                Photo backups are made and checked on your own computer, encrypted with your passphrase. Admin never sees them, so it cannot show their date or say whether one is valid: a backup
                file existing is not proof that it restores.
              </p>
              <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
                <li>To trust a backup, check it with the backup check, which opens it and compares every photo with its fingerprint.</li>
                <li>A restore goes only into an empty folder and is done by you or the person who set up the website, never from this page.</li>
              </ul>
              <p className="text-xs text-muted-foreground">How to: the user guide, Photos and backups; the runbook, Product photos.</p>
            </div>
          </Panel>
        </div>
      </div>
    </AdminShell>
  );
}
