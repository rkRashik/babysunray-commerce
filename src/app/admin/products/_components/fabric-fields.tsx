"use client";

import { useRef } from "react";
import { Checkbox } from "../../_components/action-form";
import { BilingualPair } from "./bilingual";

/** Fabric, its confirmation and care. Changing the fabric text takes the tick away: the new wording needs its own confirmation. */
export function FabricFields({ values, confirmed }: { values: Record<string, string>; confirmed: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={box}
      className="space-y-5"
      onInput={(e) => {
        const tick = box.current?.querySelector<HTMLInputElement>('input[name="fabricConfirmed"]');
        if (tick && e.target instanceof HTMLTextAreaElement && e.target.name.startsWith("fabric")) tick.checked = false;
      }}
    >
      <BilingualPair name="fabric" label="Fabric" max={1000} multiline rows={2} values={values} hint="Only what the care label or the supplier's document shows." />
      <Checkbox name="fabricConfirmed" label="I confirm the fabric statement above is accurate and backed by evidence." hint="Changing the text needs a new confirmation." defaultChecked={confirmed} />
      <BilingualPair name="care" label="Care instructions" max={1000} multiline rows={2} values={values} />
    </div>
  );
}
