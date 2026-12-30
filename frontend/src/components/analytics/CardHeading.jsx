import { CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

/** Card header with one title size across the Analytics page. */
export default function CardHeading({ icon: Icon, title, description }) {
  return (
    <CardHeader>
      <CardTitle className="flex items-center gap-2 text-base">
        {Icon && <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />}
        {title}
      </CardTitle>
      {description && <CardDescription className="text-xs sm:text-sm">{description}</CardDescription>}
    </CardHeader>
  )
}
