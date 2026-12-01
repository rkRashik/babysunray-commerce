import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import { cn } from "@/lib/utils";

// One button vocabulary for Admin. Cocoa is the page's one primary action; the outline button is everything else; ghost
// is for toolbars; destructive only inside a confirmation. 44 px tall on touch screens, 36 px (32 small) with a pointer.
export const buttonVariants = cva(
  "ad-press inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg text-sm font-semibold whitespace-nowrap select-none disabled:pointer-events-none disabled:opacity-55 aria-disabled:pointer-events-none aria-disabled:opacity-55 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground shadow-panel hover:bg-[#4a3d35]",
        outline: "border border-[#d6d0c6] bg-card text-foreground shadow-panel hover:border-input hover:bg-accent",
        secondary: "bg-secondary text-secondary-foreground hover:bg-[#e6e1d9]",
        ghost: "text-foreground hover:bg-accent",
        destructive: "bg-destructive text-white shadow-panel hover:bg-[#8f3022]",
        "destructive-outline": "border border-[#e5b8ae] bg-card text-destructive hover:bg-destructive-soft",
        link: "h-auto px-0 text-foreground underline decoration-tape decoration-[1.5px] underline-offset-4 hover:decoration-foreground",
      },
      size: {
        default: "h-11 px-4 lg:h-9 lg:px-3.5",
        sm: "h-11 px-3 text-[0.8125rem] lg:h-8",
        lg: "h-11 px-5 text-[0.9375rem]",
        icon: "size-11 lg:size-9",
        "icon-sm": "size-11 lg:size-8",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "button";
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
