"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Input, Label } from "@/components/ui/input";
import { suggestSlugAction } from "../../actions";

/**
 * The product's web address, under an "advanced" disclosure. It follows the product name (a free address is asked from the
 * server a moment after typing stops) until the Owner edits it by hand; left empty, the server makes one from the name anyway.
 */
export function SlugField() {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const touched = useRef(false);
  const [slug, setSlug] = useState("");

  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onInput = (event: Event) => {
      const target = event.target as HTMLInputElement;
      if (target.name !== "nameEn" && target.name !== "nameBn") return;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        if (touched.current) return;
        const data = new FormData(form);
        const name = String(data.get("nameEn") || data.get("nameBn") || "").trim();
        if (!name) return setSlug("");
        const suggestion = await suggestSlugAction(name).catch(() => "");
        if (!touched.current) setSlug(suggestion);
      }, 500);
    };
    form.addEventListener("input", onInput);
    return () => {
      clearTimeout(timer);
      form.removeEventListener("input", onInput);
    };
  }, []);

  return (
    <details className="group rounded-lg border bg-muted/40 px-4 py-3 open:bg-card">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-open:rotate-90" />
        <span>
          Web address (advanced) <span className="font-normal text-muted-foreground">· {slug || "made from the name"}</span>
        </span>
      </summary>
      <div className="mt-3 space-y-1.5">
        <Label htmlFor={id} className="block">
          Slug
        </Label>
        <Input
          ref={input}
          id={id}
          name="slug"
          value={slug}
          maxLength={100}
          autoComplete="off"
          spellCheck={false}
          className="max-w-xl font-mono"
          aria-describedby={`${id}-hint`}
          onChange={(event) => {
            touched.current = true;
            setSlug(event.target.value);
          }}
        />
        <p id={`${id}-hint`} className="text-[0.8125rem] text-muted-foreground">
          Suggested from the name and checked for a free address. Lowercase letters, digits and single hyphens, for example cotton-romper. It cannot be changed after the product is created.
        </p>
      </div>
    </details>
  );
}
