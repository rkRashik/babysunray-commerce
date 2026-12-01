"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { BilingualPair } from "./bilingual";

/** The description is not needed to start a draft, so it waits until it is asked for. */
export function NewProductText() {
  const [open, setOpen] = useState(false);
  if (open) return <BilingualPair name="description" label="Description" max={5000} multiline rows={4} />;
  return (
    <Button type="button" variant="ghost" onClick={() => setOpen(true)} className="-ml-3 text-ring">
      <Plus aria-hidden="true" />
      Add a description now
    </Button>
  );
}
