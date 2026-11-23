import { randomUUID } from "node:crypto";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { createProductAction } from "../../actions";
import { ActionForm, Field } from "../../_components/action-form";
import { AdminShell } from "../../_components/shell";
import { requireAdmin } from "../../_lib/session";
import { SlugField } from "../_components/slug-field";
import { SECTIONS } from "../_lib/workspace";

export const metadata = { title: "New product · Admin" };

const LANGS = [
  { suffix: "En", name: "English", native: "English", lang: undefined, placeholder: "Write in English" },
  { suffix: "Bn", name: "Bangla", native: "বাংলা", lang: "bn", placeholder: "বাংলায় লিখুন" },
] as const;

// Starting a product: only what it needs to exist (a name in either language; a description if it is ready). The rest
// happens in the product's workspace, section by section, which the side of this page shows in advance.
export default async function NewProductPage() {
  await requireAdmin("catalog:write");
  return (
    <AdminShell
      title="New draft product"
      current="products"
      design="new"
      breadcrumbs={[{ href: "/admin", label: "Products" }]}
      description="A name in English or Bangla is enough to start. A new product is a draft: drafts are never shown to customers."
    >
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_19rem] xl:max-w-6xl">
        <section aria-label="Product details" className="rounded-xl border bg-card shadow-panel">
          <ActionForm
            action={createProductAction}
            idempotencyKey={randomUUID()}
            submitLabel="Create draft"
            className="[&>div:last-child]:border-t [&>div:last-child]:px-5 [&>div:last-child]:py-4"
            secondary={
              <Button asChild variant="outline">
                <Link href="/admin">Cancel</Link>
              </Button>
            }
          >
            <div className="divide-y">
              {(
                [
                  { key: "name", label: "Name", max: 200, multiline: false, hint: "What customers see in lists and on the product page." },
                  { key: "description", label: "Description", max: 5000, multiline: true, hint: "Optional now; needed in both languages before publishing." },
                ] as const
              ).map((f) => (
                <fieldset key={f.key} className="min-w-0 px-5 py-4">
                  <legend className="float-left mb-2 w-full text-sm font-semibold">{f.label}</legend>
                  <div className="clear-left grid gap-x-4 gap-y-3 md:grid-cols-2">
                    {LANGS.map((l) => (
                      <Field
                        key={l.suffix}
                        name={`${f.key}${l.suffix}`}
                        label={`${f.label} (${l.name})`}
                        shortLabel={l.native}
                        maxLength={f.max}
                        multiline={f.multiline}
                        rows={4}
                        lang={l.lang}
                        placeholder={l.placeholder}
                        wide
                      />
                    ))}
                  </div>
                  <p className="mt-2 text-[0.8125rem] text-muted-foreground">{f.hint}</p>
                </fieldset>
              ))}
              <div className="px-5 py-4">
                <SlugField />
              </div>
            </div>
          </ActionForm>
        </section>

        {/* What comes after this step: the workspace's sections, as an unfilled growth chart. */}
        <aside aria-labelledby="after-heading" className="rounded-xl border border-dashed bg-transparent p-5">
          <h2 id="after-heading" className="text-sm font-semibold">
            After you create it
          </h2>
          <p className="mt-1 text-[0.8125rem] text-muted-foreground">The product opens in its workspace. Work through it in any order; it shows what is still needed.</p>
          <ol className="relative mt-4 space-y-4 pl-7">
            <span aria-hidden="true" className="absolute top-1.5 bottom-1.5 left-2 w-px bg-[#d9d3ca]" />
            {SECTIONS.filter((s) => s.key !== "overview").map((s) => (
              <li key={s.key} className="relative">
                <span aria-hidden="true" className="absolute top-1 -left-[1.5625rem] size-3 rounded-full border-2 border-[#cfc7bc] bg-background" />
                <p className="text-sm font-semibold">{s.label}</p>
                <p className="text-[0.8125rem] text-muted-foreground">{s.purpose}</p>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </AdminShell>
  );
}
