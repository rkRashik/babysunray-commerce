import { cn } from "@/lib/utils";

// 16 px text on a phone (no zoom on focus), 14 px with a pointer. The outline is 3:1 against white; focus adds the amber ring.
export const inputClass =
  "w-full min-w-0 rounded-lg border border-input bg-card px-3 text-base text-foreground shadow-[inset_0_1px_1px_rgb(31_26_23/0.04)] transition-[border-color,box-shadow] duration-150 placeholder:text-[#8a7f75] hover:border-[#7d7268] focus-visible:border-ring focus-visible:shadow-[0_0_0_3px_rgb(194_139_86/0.28)] focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-70 aria-[invalid=true]:border-destructive aria-[invalid=true]:shadow-[0_0_0_3px_rgb(166_58_43/0.15)] lg:text-sm";

export function Input({ className, type = "text", ...props }: React.ComponentProps<"input">) {
  return <input type={type} data-slot="input" className={cn(inputClass, "h-11 lg:h-9", className)} {...props} />;
}

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return <textarea data-slot="textarea" className={cn(inputClass, "field-sizing-content min-h-24 py-2 leading-relaxed", className)} {...props} />;
}

export function Label({ className, ...props }: React.ComponentProps<"label">) {
  return <label data-slot="label" className={cn("text-sm leading-snug font-semibold text-foreground", className)} {...props} />;
}

/** A native select drawn like the inputs: the platform's own picker on a phone, full keyboard support everywhere. */
export function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      data-slot="native-select"
      className={cn(
        inputClass,
        "h-11 cursor-pointer appearance-none bg-[url('data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2216%22%20height%3D%2216%22%20fill%3D%22none%22%20stroke%3D%22%23635950%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22m4%206%204%204%204-4%22%2F%3E%3C%2Fsvg%3E')] bg-[length:16px] bg-[right_0.625rem_center] bg-no-repeat pr-9 lg:h-9",
        className,
      )}
      {...props}
    />
  );
}
