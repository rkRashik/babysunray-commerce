"use client";

import { useId, useRef, useState } from "react";
import type { FormState } from "../../actions";
import { ActionForm } from "../../_components/action-form";
import { useHeaderForm, useUnsaved } from "../../_components/unsaved";

type Props = {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  idempotencyKey: string;
  hidden: Record<string, string>;
  children: React.ReactNode;
};

/**
 * One section of a product as a form whose Save and Discard sit in the workspace header. Discard shows the saved values again.
 * Render it with the saved version as its `key`: after a save the new values become what "saved" means.
 */
export function SectionForm(props: Props) {
  const [attempt, setAttempt] = useState(0);
  return <Attempt key={attempt} {...props} onDiscard={() => setAttempt((n) => n + 1)} />;
}

function Attempt({ onDiscard, ...form }: Props & { onDiscard: () => void }) {
  const formId = useId();
  const ref = useRef<HTMLFormElement>(null);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState(false);
  useUnsaved(dirty, ref);
  useHeaderForm({ formId, dirty, pending, discard: onDiscard });
  // Only what is inside the form counts: a dialog opened from it (a new category) renders elsewhere in the page.
  const changed = (event: React.SyntheticEvent) => {
    if (event.target instanceof Node && ref.current?.contains(event.target)) setDirty(true);
  };
  return (
    <div onInput={changed} onChange={changed}>
      <ActionForm {...form} id={formId} formRef={ref} submitLabel="Save" external onPending={setPending} />
    </div>
  );
}
