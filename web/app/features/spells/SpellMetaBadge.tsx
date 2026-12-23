import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { cn } from "~/lib/utils";

type SpellMetaBadgeKind = "source";
type SpellMetaBadgeSize = "compact" | "regular";

const kindClasses: Record<SpellMetaBadgeKind, string> = {
  source: "app-source-badge",
};

const sizeClasses: Record<SpellMetaBadgeSize, string> = {
  compact: "h-5 px-1.5 text-[10px] leading-none",
  regular: "min-h-6 px-2 py-1 text-xs leading-none",
};

export function SpellMetaBadge({
  children,
  kind = "source",
  size = "compact",
  className,
  ...props
}: {
  children: ReactNode;
  kind?: SpellMetaBadgeKind;
  size?: SpellMetaBadgeSize;
  className?: string;
} & ComponentPropsWithoutRef<"span">) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "inline-flex min-w-0 items-center rounded-sm font-medium",
        kindClasses[kind],
        sizeClasses[size],
        className,
      )}
      {...props}
    >
      {children}
    </Badge>
  );
}
