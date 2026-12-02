"use client";

import Link from "next/link";
import { flFontVariables } from "@/app/_design/fonts";
import { Button } from "@/components/ui/button";

// An unexpected failure while showing a page. A page the role may not open is answered by forbidden.tsx instead, so this
// never says "no access". The error itself is never displayed (only its reference, which carries no data).
export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className={`ad of ${flFontVariables} min-h-screen bg-background px-4 py-16 text-foreground`}>
      <div role="alert" className="mx-auto max-w-md space-y-4 rounded-xl border bg-card p-6">
        <h1 className="text-xl font-semibold">Something went wrong showing this page</h1>
        <p className="text-sm">
          The page stopped with an unexpected problem. This is not about your permissions. Changes that were shown as saved are kept; anything typed but not
          saved may need to be entered again.
        </p>
        <p className="text-sm text-muted-foreground">
          Try again. If it keeps happening, tell whoever looks after your website
          {error.digest ? (
            <>
              {" "}
              and give them this reference: <span className="font-mono">{error.digest}</span>
            </>
          ) : null}
          .
        </p>
        <div className="flex flex-wrap gap-3">
          <Button type="button" onClick={reset}>
            Try again
          </Button>
          <Button asChild variant="outline">
            <Link href="/admin/dashboard">Go to the dashboard</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
