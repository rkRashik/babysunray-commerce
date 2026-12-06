import { CheckCircle2, Circle } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { getDb } from "@/db/client";
import { storeSetupProgress } from "@/modules/settings/progress";
import { AdminShell } from "../_components/shell";
import { requireAdmin } from "../_lib/session";

export const metadata = { title: "Store setup · Admin" };

// The store setup checklist: each step links to the normal Admin page where it is done, and is "done" when the store's own
// data says so. Nothing is forced: the dashboard and every page work at any point.
export default async function OnboardingPage() {
  const principal = await requireAdmin("settings:write");
  const steps = await storeSetupProgress(getDb(), principal);
  const required = steps.filter((s) => s.required);
  const done = required.filter((s) => s.done).length;
  return (
    <AdminShell title="Store setup" current="onboarding" design="new" description="The settings a new shop needs, in order. Each step links to where it is done.">
      <p className="text-sm text-muted-foreground" data-testid="setup-progress">
        {done} of {required.length} essential steps done. You can do them in any order, and change everything later.
      </p>
      <ol className="max-w-4xl divide-y overflow-hidden rounded-xl border bg-card shadow-panel">
        {steps.map((s, i) => (
          <li key={s.id}>
            <Link href={s.href} className="flex items-start gap-3 px-5 py-3.5 text-foreground no-underline transition-colors duration-150 hover:bg-accent" data-testid={`setup-step-${s.id}`} data-done={s.done}>
              {s.done ? <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-success" /> : <Circle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-input" />}
              <span className="min-w-0 flex-1">
                <span className="block font-medium">
                  {i + 1}. {s.title}
                </span>
                <span className="block text-sm text-muted-foreground">{s.detail}</span>
              </span>
              <Badge tone={s.done ? "success" : s.required ? "warning" : "neutral"} className="mt-0.5">
                {s.done ? "Done" : s.required ? "To do" : "Optional"}
              </Badge>
            </Link>
          </li>
        ))}
      </ol>
    </AdminShell>
  );
}
