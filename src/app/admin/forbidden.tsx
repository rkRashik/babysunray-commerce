import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ROLE_INFO } from "@/modules/auth/permissions";
import { AdminShell } from "./_components/shell";
import { Panel } from "./_components/work-panel";
import { currentPrincipal } from "./_lib/session";

export const metadata = { title: "Not part of your role · Admin" };

// A page the signed-in role may not open (requireAdmin calls forbidden(), status 403). Nothing of the refused page was read:
// this says so in words and offers the role's own navigation, without naming or describing what was asked for.
export default async function AdminForbidden() {
  const principal = await currentPrincipal().catch(() => null);
  if (!principal) redirect("/admin/login");
  const role = ROLE_INFO[principal.role].label;
  return (
    <AdminShell title="This page is not part of your role" design="new">
      <Panel id="refused" title="Nothing on that page was opened" className="max-w-2xl">
        <div className="space-y-4 px-5 pb-5 text-sm">
          <p>
            Your role, <strong className="font-medium">{role}</strong>, does not include this page. This is a permission, not a fault: nothing went wrong and nothing
            was changed.
          </p>
          <p className="text-muted-foreground">The menu lists every page your role can open. If your work needs this one, ask the Owner to change your role.</p>
          <Button asChild>
            <Link href="/admin/dashboard">Go to the dashboard</Link>
          </Button>
        </div>
      </Panel>
    </AdminShell>
  );
}
