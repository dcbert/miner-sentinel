import { cn } from "@/lib/utils"
import * as React from "react"

const Label = React.forwardRef(({ className, ...props }, ref) => (
  <label
    ref={ref}
    className={cn(
      "text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:text-muted-foreground",
      className
    )}
    {...props}
  />
))
Label.displayName = "Label"

export { Label }
