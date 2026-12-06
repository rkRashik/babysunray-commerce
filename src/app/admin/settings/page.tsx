import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { getDb } from "@/db/client";
import { roleHasPermission } from "@/modules/auth/permissions";
import { enabledPaymentMethods, METHOD_LABELS } from "@/modules/settings/payments";
import { storeSetupProgress } from "@/modules/settings/progress";
import { AdminShell } from "../_components/shell";
import { requireAdmin } from "../_lib/session";
import { SETTINGS_PAGES, SettingsFrame } from "./_components/settings-frame";

export const metadata = { title: "Settings · Admin" };

// Every setting on one page, each with its state read from the store's own data and one press to the page that changes it.
// Nothing is changed here, and no secret or environment value is shown.
export default async function SettingsOverviewPage() {
  const principal = await requireAdmin("settings:write");
  const db = getDb();
  const [steps, methods] = await Promise.all([storeSetupProgress(db, principal), enabledPaymentMethods(db)]);
  const done = (id: string) => steps.find((s) => s.id === id)?.done ?? false;
  const state: Record<string, { text: string; ok: boolean } | null> = {
    store: done("identity") && done("contact") ? { text: "Name and contact set", ok: true } : { text: done("identity") ? "No contact channel yet" : "Store name not set", ok: false },
    delivery: done("zones") ? { text: "Both areas take orders", ok: true } : { text: "An area cannot take orders yet", ok: false },
    payments: methods.length ? { text: `Cash on delivery and ${methods.map((m) => METHOD_LABELS[m.method].en).join(", ")}`, ok: true } : { text: "Cash on delivery only", ok: true },
    publication: done("rule") ? { text: "Approved", ok: true } : { text: "Not chosen yet", ok: false },
    staff: null,
    security: null,
    media: null,
  };
  const required = steps.filter((s) => s.required);
  const pages = SETTINGS_PAGES.filter((p) => p.key !== "overview" && (p.permission === null || roleHasPermission(principal.role, p.permission)));

  return (
    <AdminShell title="Settings" current="settings" design="new" description="How your shop is set up. Each setting opens on its own page, where it is changed and saved.">
      <SettingsFrame current="overview" principal={principal}>
        <ul className="grid gap-px overflow-hidden rounded-xl border bg-border shadow-panel sm:grid-cols-2" aria-label="Settings">
          {pages.map((p) => {
            const s = state[p.key];
            return (
              <li key={p.key} className="bg-card">
                <Link href={p.href} className="flex h-full items-start gap-3 px-5 py-4 text-foreground no-underline transition-colors duration-150 hover:bg-accent" data-testid={`setting-${p.key}`}>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{p.label}</span>
                    <span className="block text-sm text-muted-foreground">{p.purpose}</span>
                    {s ? (
                      <Badge tone={s.ok ? "success" : "warning"} className="mt-2">
                        {s.text}
                      </Badge>
                    ) : null}
                  </span>
                  <ChevronRight aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            );
          })}
        </ul>
        <p className="text-sm text-muted-foreground">
          {required.filter((s) => s.done).length} of {required.length} essential setup steps are done.{" "}
          <Link href="/admin/onboarding" className="text-ring underline underline-offset-4">
            Open the store setup checklist
          </Link>
        </p>
      </SettingsFrame>
    </AdminShell>
  );
}
