import { cn } from "@/lib/utils"
import * as React from "react"

const Button = React.forwardRef(
  ({ className, variant = "default", size = "default", ...props }, ref) => {
    return (
      <button
        className={cn(
          "inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:text-muted-foreground max-sm:min-h-11",
          {
            "bg-primary text-primary-foreground hover:bg-primary/90 disabled:bg-muted": variant === "default",
            "bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:bg-muted": variant === "destructive",
            "border border-input bg-background hover:bg-accent hover:text-accent-foreground disabled:border-border disabled:bg-muted": variant === "outline",
            "bg-secondary text-secondary-foreground hover:bg-secondary/80 disabled:bg-muted": variant === "secondary",
            "hover:bg-accent hover:text-accent-foreground": variant === "ghost",
            "text-primary underline-offset-4 hover:underline": variant === "link",
          },
          {
            "h-9 px-4": size === "default",
            "h-8 px-3": size === "sm",
            "h-10 px-8": size === "lg",
            "h-9 w-9 max-sm:min-w-11": size === "icon",
          },
          className
        )}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"

export { Button }
