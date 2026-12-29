import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "press touch-target inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold cursor-pointer touch-manipulation transition-[background-color,border-color,color,filter,box-shadow,transform] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed aria-[busy=true]:cursor-wait aria-[busy=true]:opacity-85 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "btn-magnetic-sheen bg-primary text-primary-foreground shadow-[var(--shadow-glow)] hover:bg-primary/90 hover:brightness-110",
        destructive:
          "bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90",
        outline:
          "border border-border bg-card/70 text-foreground shadow-sm backdrop-blur-sm hover:border-primary/45 hover:bg-secondary/90",
        secondary:
          "border border-border/60 bg-secondary text-secondary-foreground shadow-sm hover:bg-secondary/85 hover:border-primary/30",
        ghost: "hover:bg-secondary/80 hover:text-foreground",
        link: "text-primary-ink underline-offset-4 hover:underline",
      },
      size: {
        default: "min-h-11 px-4 py-2",
        sm: "min-h-10 rounded-lg px-3 text-xs",
        lg: "min-h-12 rounded-xl px-6 sm:px-8",
        icon: "min-h-11 min-w-11 rounded-xl",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      asChild = false,
      loading = false,
      disabled,
      children,
      onPointerMove,
      ...props
    },
    ref,
  ) => {
    const Comp = asChild ? Slot : "button";
    const handlePointerMove = React.useCallback(
      (e: React.PointerEvent<HTMLButtonElement>) => {
        if ((variant === undefined || variant === "default") && e.pointerType !== "touch") {
          const rect = e.currentTarget.getBoundingClientRect();
          e.currentTarget.style.setProperty("--btn-glint-x", `${e.clientX - rect.left}px`);
          e.currentTarget.style.setProperty("--btn-glint-y", `${e.clientY - rect.top}px`);
        }
        onPointerMove?.(e);
      },
      [variant, onPointerMove],
    );

    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        onPointerMove={handlePointerMove}
        {...props}
      >
        {asChild ? (
          children
        ) : (
          <>
            {loading && <Loader2 className="animate-spin" aria-hidden="true" />}
            {children}
          </>
        )}
      </Comp>
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
