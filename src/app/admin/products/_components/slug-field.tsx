"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Input, Label } from "@/components/ui/input";
import { suggestSlugAction } from "../../actions";

/**
 * The product's web address. It follows the product name (a free address is asked from the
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
    <div className="space-y-1.5">
      <Label htmlFor={id} className="block">
        Web address
      </Label>
      <div className="relative">
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground">
          /
        </span>
        <Input
          ref={input}
          id={id}
          name="slug"
          value={slug}
          maxLength={100}
          autoComplete="off"
          spellCheck={false}
          className="pl-6"
          placeholder="made from the name"
          aria-describedby={`${id}-hint`}
          onChange={(event) => {
            touched.current = true;
            setSlug(event.target.value);
          }}
        />
      </div>
      <p id={`${id}-hint`} className="text-[0.8125rem] text-muted-foreground">
        Made from the name. It cannot be changed after the product is created.
      </p>
    </div>
  );
}
