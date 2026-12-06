import "server-only";
import { headers } from "next/headers";
import { forbidden, redirect } from "next/navigation";
import { cache } from "react";
import { currentStoreIdentity } from "@/app/_design/identity";
import { getDb } from "@/db/client";
import { type Permission, roleHasPermission } from "@/modules/auth/permissions";
import { assertPermission, getPrincipal, type Principal } from "@/modules/auth/principal";
import { getAuth } from "@/modules/auth/server";
import { AuthConfigError } from "@/modules/auth/settings";

// Admin access. Every page and Server Action calls one of these itself (a layout check alone is not
// access control). Only the HttpOnly session cookie is used (getPrincipal); an Authorization header is
// ignored, so Bearer tokens never authenticate Admin.

/**
 * The verified principal of this browser request, or null. Verified once per server render (React `cache`), so the
 * page's own check and the shell's navigation read the same session and role; a Server Action verifies afresh.
 */
export const currentPrincipal = cache(async (): Promise<Principal | null> => {
  // headers() first: it marks the page as per-request, so nothing here runs (or needs secrets) at build time.
  const requestHeaders = await headers();
  return getPrincipal(getAuth(), getDb(), requestHeaders);
});

/**
 * Redirects to the sign-in page without a session (or while sign-in is not configured, where that page says
 * why); without every permission, a page render answers 403 (forbidden.tsx) and a Server Action throws FORBIDDEN.
 */
export async function requireAdmin(...permissions: Permission[]): Promise<Principal> {
  // A page always shows the store name in its shell: read it while the session is checked instead of after the page's own
  // queries (each database round trip costs tens of milliseconds on a hosted database). Server Actions do not render a shell.
  const action = Boolean((await headers()).get("next-action"));
  if (!action) void currentStoreIdentity();
  const principal = await currentPrincipal().catch((error: unknown) => {
    if (error instanceof AuthConfigError) redirect("/admin/login");
    throw error;
  });
  if (!principal) redirect("/admin/login");
  // A page its role may not open answers 403 with forbidden.tsx (the role's own navigation, never the page's data); a Server
  // Action still throws FORBIDDEN, which its form reports.
  if (!action && permissions.some((permission) => !roleHasPermission(principal.role, permission))) forbidden();
  for (const permission of permissions) assertPermission(principal, permission);
  return principal;
}
