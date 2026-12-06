import { cn } from "@/lib/utils";

// Data tables: quiet header, hairline rows, tabular figures in numeric columns (`num`).
export function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <div className="relative w-full overflow-x-auto">
      <table className={cn("w-full caption-bottom border-collapse text-sm", className)} {...props} />
    </div>
  );
}

export function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return <thead className={cn("[&_tr]:border-b", className)} {...props} />;
}

export function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return <tbody className={cn("[&_tr:last-child]:border-0", className)} {...props} />;
}

export function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return <tr className={cn("border-b transition-colors duration-150 hover:bg-[#faf9f7]", className)} {...props} />;
}

export function TableHead({ className, num, ...props }: React.ComponentProps<"th"> & { num?: boolean }) {
  return (
    <th
      scope="col"
      className={cn("h-9 px-3 text-left align-middle text-xs font-semibold whitespace-nowrap text-muted-foreground first:pl-5 last:pr-5", num && "text-right", className)}
      {...props}
    />
  );
}

export function TableCell({ className, num, ...props }: React.ComponentProps<"td"> & { num?: boolean }) {
  return <td className={cn("px-3 py-2.5 align-middle first:pl-5 last:pr-5", num && "text-right tabular-nums", className)} {...props} />;
}
