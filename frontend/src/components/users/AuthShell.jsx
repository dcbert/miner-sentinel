import { Card, CardContent } from '@/components/ui/card'

/** Centred page for login and the forced password change. */
export default function AuthShell({ title, description, children, footer }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-10 text-foreground">
      <div className="w-full max-w-[400px] space-y-6">
        <div className="flex flex-col items-center text-center">
          <img src="/logo.svg" alt="" width={48} height={48} className="mb-4 h-12 w-12 rounded-lg" draggable={false} />
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {description && <p className="mt-2 text-sm text-muted-foreground">{description}</p>}
        </div>
        <Card>
          <CardContent className="pt-4 sm:pt-6">{children}</CardContent>
        </Card>
        {footer}
      </div>
    </main>
  )
}
