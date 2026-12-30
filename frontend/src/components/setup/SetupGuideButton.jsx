import { Button } from '@/components/ui/button'
import { ListChecks } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useNavigate } from 'react-router-dom'

export default function SetupGuideButton({ variant = 'outline', icon = true, className }) {
  const navigate = useNavigate()
  return (
    <Button variant={variant} onClick={() => navigate('/setup')} className={cn('w-full sm:w-auto', className)}>
      {icon && <ListChecks className="mr-2 h-4 w-4" />}
      Setup guide
    </Button>
  )
}
