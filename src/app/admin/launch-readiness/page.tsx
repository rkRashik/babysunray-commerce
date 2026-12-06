import { ChevronDown, LockKeyhole } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { getDb } from "@/db/client";
import { type CheckStatus, launchReadiness } from "@/modules/launch/readiness";
import { AdminShell } from "../_components/shell";
import { Panel } from "../_components/work-panel";
import { requireAdmin } from "../_lib/session";

export const metadata = { title: "Launch readiness · Admin" };

// What still blocks a public shop, from live data where the system can check it (src/modules/launch/readiness.ts). No score
// or percentage: the strip counts checks by what they are (a blocker, work still to do, a founder decision, not verified, done),
// and each row says what it rests on and what happens next. Blockers and the founder's decisions come first; a section with
// nothing to do or decide starts folded, one press from every check. Nothing on this page can open the shop.

const STATUS: Record<CheckStatus, { label: string; plural: string; tone: "success" | "warning" | "info" | "neutral" | "outline"; meaning: string }> = {
  incomplete: { label: "Incomplete", plural: "Incomplete", tone: "warning", meaning: "Work or configuration still missing" },
  founder_approval: { label: "Requires founder approval", plural: "Founder decisions", tone: "info", meaning: "Waiting for your decision" },
  not_verified: { label: "Not verified", plural: "Not verified", tone: "neutral", meaning: "Advisory: built, not yet proven live" },
  ready: { label: "Ready", plural: "Ready", tone: "success", meaning: "Completed checks" },
  not_applicable: { label: "Not applicable", plural: "Not applicable", tone: "outline", meaning: "Does not apply here" },
};
const ORDER: CheckStatus[] = ["founder_approval", "incomplete", "not_verified", "ready", "not_applicable"];
// A section with one of these stays open: it asks for work or a decision.
const OPEN: CheckStatus[] = ["incomplete", "founder_approval"];
const isStatus = (v: unknown): v is CheckStatus => typeof v === "string" && Object.hasOwn(STATUS, v);

export default async function LaunchReadinessPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const principal = await requireAdmin("launch:read");
  const readiness = await launchReadiness(getDb(), principal);
  const { show } = await searchParams;
  const only = isStatus(show) ? show : null;
  const all = readiness.sections.flatMap((s) => s.checks);
  const count = (status: CheckStatus) => all.filter((c) => c.status === status).length;
  const decisions = readiness.sections.flatMap((s) => s.checks.filter((c) => c.status === "founder_approval").map((c) => ({ ...c, section: s.title })));

  return (
    <AdminShell title="Launch readiness" current="launch" design="new" description="What still stands between this shop and opening it to the public.">
      <div role="note" className="flex items-start gap-3 rounded-xl border bg-card px-5 py-4 text-sm shadow-panel">
        <LockKeyhole aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        <p>
          <strong>The public shop is closed.</strong> Nothing on this page can open it. Public checkout stays disabled until you approve and publish the delivery, return and privacy policies and the
          decisions below are made. A passing check is evidence about this system only: it is not legal approval, and it does not make a host or a policy safe.
        </p>
      </div>

      <nav aria-label="Checks by status">
        <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border shadow-panel sm:grid-cols-3 lg:grid-cols-5">
          <li className="bg-card">
            <a href="#blockers" className="block px-4 py-3 text-foreground no-underline hover:bg-accent">
              <span className="block text-xs text-muted-foreground">Launch blockers</span>
              <span className="block text-xl font-semibold tabular-nums">{readiness.gate.blockers.length}</span>
              <span className="block text-xs text-muted-foreground">Keep public checkout closed</span>
            </a>
          </li>
          {ORDER.filter((s) => s !== "not_applicable").map((status) => (
            <li key={status} className="bg-card">
              <Link
                href={only === status ? "/admin/launch-readiness" : `/admin/launch-readiness?show=${status}`}
                aria-current={only === status ? "page" : undefined}
                className="block px-4 py-3 text-foreground no-underline hover:bg-accent aria-[current=page]:bg-secondary"
              >
                <span className="block text-xs text-muted-foreground">{STATUS[status].plural}</span>
                <span className="block text-xl font-semibold tabular-nums">{count(status)}</span>
                <span className="block text-xs text-muted-foreground">{STATUS[status].meaning}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {only ? (
        <p role="status" className="flex flex-wrap items-center gap-2 text-sm">
          Showing only <Badge tone={STATUS[only].tone}>{STATUS[only].label}</Badge>
          <Link href="/admin/launch-readiness" className="text-ring underline underline-offset-4">
            Show every check
          </Link>
        </p>
      ) : null}

      {only ? null : (
        <Panel id="blockers" title="Why public checkout is closed">
          <p className="border-t px-5 pt-4 text-sm font-medium" data-testid="gate-count">
            {readiness.gate.blockers.length === 1 ? "1 thing keeps" : `${readiness.gate.blockers.length} things keep`} public checkout closed. Each says what comes next.
          </p>
          <ol className="grid gap-x-8 gap-y-3 px-5 py-4 text-sm lg:grid-cols-2" data-testid="gate-blockers">
            {readiness.gate.blockers.map((b, i) => (
              <li key={b.id} className="flex gap-3">
                <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold tabular-nums">
                  {i + 1}
                </span>
                <span>
                  <span className="font-medium">{b.reason}</span>
                  <span className="block text-muted-foreground">Next: {b.next}</span>
                </span>
              </li>
            ))}
          </ol>
        </Panel>
      )}

      {only || decisions.length === 0 ? null : (
        <Panel id="decisions" title="Waiting for your decision">
          <ul className="divide-y border-t text-sm" data-testid="founder-decisions">
            {decisions.map((d) => (
              <li key={d.id} className="px-5 py-3">
                <p className="font-medium">
                  <a href={`#check-${d.id}`} className="text-foreground underline decoration-tape underline-offset-4 hover:decoration-foreground">
                    {d.label}
                  </a>
                  <span className="font-normal text-muted-foreground"> · {d.section}</span>
                </p>
                {d.next ? <p className="mt-1 text-muted-foreground">Next: {d.next}</p> : null}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
        {readiness.sections.map((section) => {
          const checks = only ? section.checks.filter((c) => c.status === only) : section.checks;
          if (only && checks.length === 0) return null;
          return (
            <details
              key={section.id}
              id={`section-${section.id}`}
              open={Boolean(only) || section.checks.some((c) => OPEN.includes(c.status))}
              className="group min-w-0 scroll-mt-20 rounded-xl border bg-card"
              data-testid={`section-${section.id}`}
            >
              <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 [&::-webkit-details-marker]:hidden">
                <h2 className="text-[0.9375rem] font-semibold">{section.title}</h2>
                {/* A count of checks by status, not a score: each row still says what it rests on. */}
                <span className="flex flex-1 flex-wrap gap-1.5">
                  {ORDER.map((status) => {
                    const n = section.checks.filter((c) => c.status === status).length;
                    return n ? (
                      <Badge key={status} tone={STATUS[status].tone}>
                        {n} {STATUS[status].label.toLowerCase()}
                      </Badge>
                    ) : null;
                  })}
                </span>
                <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
              </summary>
              <ul className="divide-y border-t">
                {checks.map((check) => (
                  <li key={check.id} id={`check-${check.id}`} className="scroll-mt-20 px-5 py-3" data-testid={`check-${check.id}`}>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="font-medium">
                        {check.href ? (
                          <Link href={check.href} className="text-foreground underline decoration-tape underline-offset-4 hover:decoration-foreground">
                            {check.label}
                          </Link>
                        ) : (
                          check.label
                        )}
                      </p>
                      <Badge tone={STATUS[check.status].tone}>{STATUS[check.status].label}</Badge>
                    </div>
                    <p className="mt-1 text-sm">{check.evidence}</p>
                    {check.next ? <p className="mt-1 text-sm text-muted-foreground">Next: {check.next}</p> : null}
                  </li>
                ))}
              </ul>
            </details>
          );
        })}
      </div>
    </AdminShell>
  );
}
