import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-lg px-2.5 py-0.5 text-[11px] font-medium transition-colors",
  {
    variants: {
      variant: {
        default: "bg-md-primary-container text-md-on-primary-container",
        secondary: "bg-md-secondary-container text-md-on-secondary-container",
        destructive: "bg-md-error-container text-md-on-error-container",
        outline: "border border-md-outline-variant text-foreground",
        emerald: "bg-md-tertiary-container text-md-on-tertiary-container",
        amber: "bg-amber-500/15 text-amber-300",
        red: "bg-md-error-container text-md-on-error-container",
        sky: "bg-md-primary-container text-md-on-primary-container",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}
