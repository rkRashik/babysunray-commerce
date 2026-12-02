import { randomUUID } from "node:crypto";
import { getDb } from "@/db/client";
import { isStaffRole, ROLE_INFO, ROLES, STAFF_ROLES } from "@/modules/auth/permissions";
import { type AccessEvent, LINK_HOURS, staffOverview } from "@/modules/auth/staff";
import { emailAvailable } from "@/modules/email/service";
import { ActionForm, Field, SelectField } from "../_components/action-form";
import { Badge } from "@/components/ui/badge";
import { FormDialog } from "../_components/form-dialog";
import { AdminShell, formatTime, noticeFor } from "../_components/shell";
import { Panel } from "../_components/work-panel";
import { requireAdmin } from "../_lib/session";
import { changeRoleAction, inviteStaffAction, passwordLinkAction, revokeLinkAction, revokeSessionsAction, setEnabledAction } from "./actions";

export const metadata = { title: "Staff & access · Admin" };

const roleOptions = STAFF_ROLES.map((r) => ({ value: r, label: ROLE_INFO[r].label }));
const roleLabel = (role: unknown) => (typeof role === "string" && (ROLES as readonly string[]).includes(role) ? ROLE_INFO[role as (typeof ROLES)[number]].label : "a role");

/** One line of access history in plain words. Ids and roles only are stored; names come from the accounts. */
function describe(e: AccessEvent): string {
  const who = e.actorName ?? "The system";
  const whom = e.subjectName ?? "someone";
  const d = e.detail;
  switch (e.event) {
    case "staff_invited":
      return `${who} sent an invitation as ${roleLabel(d.role)}`;
    case "staff_invitation_revoked":
      return `${who} revoked a link`;
    case "staff_joined":
      return `${whom} accepted the invitation as ${roleLabel(d.role)}`;
    case "staff_role_changed":
      return `${who} changed ${whom} from ${roleLabel(d.roleBefore)} to ${roleLabel(d.roleAfter)}`;
    case "staff_disabled":
      return `${who} disabled ${whom}'s access`;
    case "staff_enabled":
      return `${who} re-enabled ${whom}'s access`;
    case "staff_sessions_revoked":
      return `${who} signed ${whom} out everywhere`;
    case "staff_password_link":
      return `${who} sent ${whom} a set-password link`;
    case "staff_password_set":
      return `${whom} set a new password`;
    case "access_changed":
      return `Access record changed for ${whom}${d.roleAfter ? ` (${roleLabel(d.roleAfter)})` : ""}${d.disabledAfter === true ? ", disabled" : ""}`;
    default:
      return e.event.replace(/_/g, " ");
  }
}

const LINK_STATE: Record<string, { label: string; tone: "warning" | "success" | "neutral" }> = {
  open: { label: "Waiting to be used", tone: "warning" },
  expired: { label: "Expired", tone: "neutral" },
  accepted: { label: "Used", tone: "success" },
  revoked: { label: "Revoked", tone: "neutral" },
};

// Staff & access (ADR-0013): who can use Admin, with which role, and the history of every change. Owner only (users:manage).
export default async function StaffPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const principal = await requireAdmin("users:manage");
  const { done } = await searchParams;
  const { members, links, history } = await staffOverview(getDb(), principal);
  const email = emailAvailable();
  const notices: Record<string, string> = {
    invited: "Invitation emailed. It works once, for 72 hours.",
    "password-link": "Set-password link emailed. It works once, for 72 hours.",
    "link-revoked": "Link revoked. It no longer works.",
    "role-changed": "Role changed. It applies from their next page.",
    "staff-disabled": "Access disabled. They were signed out everywhere and cannot sign in.",
    "staff-enabled": "Access re-enabled. They can sign in again with their password.",
    "sessions-ended": "Signed out everywhere. They can sign in again with their password.",
  };
  const notice = typeof done === "string" ? (notices[done] ?? noticeFor(done)) : undefined;
  const open = links.filter((l) => l.state === "open");

  return (
    <AdminShell
      title="Staff & access"
      current="staff"
      design="new"
      notice={notice}
      description="Who can sign in to Admin and what each person may do. The server checks every page and action; staff can never become an Owner, and nothing here changes your own access."
    >
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-5">
          <Panel id="people" title="People with access" aside={<span className="text-xs text-muted-foreground">{members.length} {members.length === 1 ? "person" : "people"}</span>}>
            <ul className="divide-y border-t" aria-label="People with access" data-testid="staff-list">
              {members.map((m) => {
                const staff = isStaffRole(m.role);
                return (
                  <li key={m.userId} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3" data-testid="staff-member" data-email={m.email}>
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="font-medium">
                        {m.name}
                        {m.userId === principal.userId ? <span className="font-normal text-muted-foreground"> (you)</span> : null}
                      </p>
                      <p className="text-sm break-all text-muted-foreground">{m.email}</p>
                      <p className="text-xs text-muted-foreground">
                        {m.lastSignInAt ? `Last signed in ${formatTime(m.lastSignInAt)}` : "Has not signed in yet"}
                        {m.activeSessions ? `, signed in on ${m.activeSessions} device${m.activeSessions === 1 ? "" : "s"} now` : ""}
                      </p>
                    </div>
                    <p className="flex flex-wrap gap-1.5">
                      <Badge tone={m.role === "owner" ? "info" : "neutral"} data-testid="staff-role">
                        {ROLE_INFO[m.role].label}
                      </Badge>
                      <Badge tone={m.disabled ? "danger" : "success"} data-testid="staff-status">
                        {m.disabled ? "Disabled" : "Active"}
                      </Badge>
                    </p>
                    {staff ? (
                      <FormDialog
                        key={`${m.userId}-${m.role}-${m.disabled}-${m.activeSessions}`}
                        label="Manage access"
                        name={m.name}
                        size="sm"
                        title={`Manage ${m.name}'s access`}
                        description={`${ROLE_INFO[m.role].label}, ${m.disabled ? "disabled" : "active"}. Every change is recorded in the access history.`}
                      >
                        <div className="space-y-5">
                          <ActionForm action={changeRoleAction} idempotencyKey={randomUUID()} hidden={{ userId: m.userId, fromRole: m.role }} submitLabel="Change role" variant="secondary">
                            <SelectField name="role" label="Role" options={roleOptions} defaultValue={m.role} hint="Takes effect on their next page or action. Only staff roles can be given." />
                          </ActionForm>
                          <div className="flex flex-wrap gap-2 border-t pt-4">
                            {m.activeSessions > 0 ? (
                              <ActionForm
                                action={revokeSessionsAction}
                                idempotencyKey={randomUUID()}
                                hidden={{ userId: m.userId }}
                                submitLabel="Sign out everywhere"
                                variant="secondary"
                                confirm={`Sign ${m.name} out on every device? They can sign in again with their password.`}
                              />
                            ) : null}
                            <ActionForm
                              action={passwordLinkAction}
                              idempotencyKey={randomUUID()}
                              hidden={{ userId: m.userId }}
                              submitLabel={email ? "Email a set-password link" : "Create a set-password link"}
                              variant="secondary"
                              confirm={`Create a link for ${m.name} to set a new password? Their current password keeps working until they use it.`}
                            />
                          </div>
                          <div className="border-t pt-4">
                            {m.disabled ? (
                              <ActionForm action={setEnabledAction} idempotencyKey={randomUUID()} hidden={{ userId: m.userId, enabled: "true" }} submitLabel="Re-enable access" variant="secondary" />
                            ) : (
                              <ActionForm
                                action={setEnabledAction}
                                idempotencyKey={randomUUID()}
                                hidden={{ userId: m.userId, enabled: "false" }}
                                submitLabel="Disable access"
                                variant="secondary"
                                danger
                                confirm={`Disable ${m.name}'s access? They are signed out everywhere at once and cannot sign in until you re-enable them.`}
                              />
                            )}
                          </div>
                        </div>
                      </FormDialog>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </Panel>

          <Panel id="links" title="Invitations and links">
            {links.length ? (
              <ul className="divide-y border-t text-sm" aria-label="Invitations and links" data-testid="staff-links">
                {links.map((l) => (
                  <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                    <div className="min-w-0">
                      <p className="font-medium break-all">{l.email}</p>
                      <p className="text-xs text-muted-foreground">
                        {l.kind === "invite" ? `Invitation as ${roleLabel(l.role)}` : "Set-password link"}, created {formatTime(l.createdAt)}
                        {l.state === "open" ? `, works until ${formatTime(l.expiresAt)}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={LINK_STATE[l.state].tone}>{LINK_STATE[l.state].label}</Badge>
                      {l.state === "open" ? (
                        <ActionForm action={revokeLinkAction} idempotencyKey={randomUUID()} hidden={{ invitationId: l.id }} submitLabel="Revoke" variant="secondary" compact danger confirm="Revoke this link? It stops working at once." />
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="border-t px-5 py-4 text-sm text-muted-foreground">No invitations yet. Invite someone when you need help with orders, products or stock.</p>
            )}
            {open.length ? <p className="border-t px-5 py-3 text-xs text-muted-foreground">Sending a new link to the same address revokes the old one.</p> : null}
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel id="invite" title="Invite someone">
            <div className="space-y-3 border-t px-5 py-4">
              <p className="text-sm text-muted-foreground">
                {email
                  ? `We email them a link that works once, for ${LINK_HOURS} hours. They choose their own name and password; you never see or send a password.`
                  : `Email is not set up, so you get a link to send them privately (for example on WhatsApp). It works once, for ${LINK_HOURS} hours. They choose their own name and password.`}
              </p>
              <ActionForm action={inviteStaffAction} idempotencyKey={randomUUID()} submitLabel={email ? "Send invitation" : "Create invitation link"}>
                <Field name="email" label="Their email" required maxLength={254} hint="They sign in with this address. It must not already have an Admin account." wide />
                <SelectField name="role" label="Role" options={roleOptions} defaultValue="orders" hint="You can change it later. See what each role can do below." />
              </ActionForm>
            </div>
          </Panel>

          <Panel id="history" title="Access history">
            {history.length ? (
              <ol className="max-h-96 overflow-y-auto border-t px-5 py-4 text-sm" aria-label="Access history" data-testid="access-history" tabIndex={0}>
                {history.map((e, n) => (
                  <li key={e.id} className="relative border-l pb-3 pl-4 last:border-transparent last:pb-0">
                    <span aria-hidden="true" className={`absolute top-1 -left-[0.3125rem] size-2.5 rounded-full border-2 border-card ${n === 0 ? "bg-foreground" : "bg-input"}`} />
                    <p className="font-medium">{describe(e)}</p>
                    <p className="text-xs text-muted-foreground">{formatTime(e.at)}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="border-t px-5 py-4 text-sm text-muted-foreground">Nothing has changed yet.</p>
            )}
          </Panel>
        </div>
      </div>

      <Panel id="roles" title="What each role can do">
        {/* Each role's name and line first; on a phone its full lists fold behind one press each (they are long), and from a
            tablet up they are shown in the grid. */}
        <ul className="divide-y border-t sm:hidden" aria-label="Roles">
          {ROLES.map((role) => (
            <li key={role} className="px-5 py-3 text-sm">
              <p className="font-semibold">{ROLE_INFO[role].label}</p>
              <p className="text-muted-foreground">{ROLE_INFO[role].summary}</p>
              <details>
                <summary className="inline-flex min-h-11 cursor-pointer items-center text-ring">What it can and cannot do</summary>
                <RoleLists role={role} />
              </details>
            </li>
          ))}
        </ul>
        <div className="hidden gap-px overflow-hidden border-t bg-border sm:grid sm:grid-cols-2 xl:grid-cols-5" data-testid="role-guide">
          {ROLES.map((role) => (
            <div key={role} className="space-y-2 bg-card px-5 py-4 text-sm">
              <p className="font-semibold">{ROLE_INFO[role].label}</p>
              <p className="text-muted-foreground">{ROLE_INFO[role].summary}</p>
              <RoleLists role={role} />
            </div>
          ))}
        </div>
      </Panel>
    </AdminShell>
  );
}

function RoleLists({ role }: { role: (typeof ROLES)[number] }) {
  const info = ROLE_INFO[role];
  return (
    <div className="space-y-2">
      <ul className="list-disc space-y-0.5 ps-4" aria-label={`${info.label} can`}>
        {info.can.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      {info.cannot.length ? (
        <>
          <p className="pt-1 text-xs font-semibold text-muted-foreground">Cannot</p>
          <ul className="list-disc space-y-0.5 ps-4 text-muted-foreground" aria-label={`${info.label} cannot`}>
            {info.cannot.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
