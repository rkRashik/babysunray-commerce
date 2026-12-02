"use client";

/**
 * Shows, as it is typed, the difference between a counted number and the system's on hand on the same line (`data-system` on
 * the line, the first <output> in it). Only a preview: the saved difference is the server's, against the balance when saved.
 */
export function LiveDifference({ children }: { children: React.ReactNode }) {
  return (
    <div
      onInput={(event) => {
        const input = event.target as HTMLInputElement;
        const line = input.closest<HTMLElement>("[data-system]");
        const out = line?.querySelector("output");
        if (!line || !out || !/^count\d+$/.test(input.name)) return;
        const raw = input.value.trim();
        const diff = /^\d+$/.test(raw) ? Number(raw) - Number(line.dataset.system) : null;
        out.textContent = diff === null ? "—" : diff > 0 ? `+${diff}` : String(diff);
      }}
    >
      {children}
    </div>
  );
}
