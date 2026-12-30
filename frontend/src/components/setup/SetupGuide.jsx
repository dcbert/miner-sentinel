import { dismissSetup } from '@/components/setup/setupState'
import AlertStep from '@/components/setup/AlertStep'
import FindMinersStep from '@/components/setup/FindMinersStep'
import FirstDataStep from '@/components/setup/FirstDataStep'
import PoolStep from '@/components/setup/PoolStep'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import api from '@/lib/api'
import { unwrapList } from '@/lib/devices'
import { cn } from '@/lib/utils'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

const STEPS = [
  { label: 'Miners', title: 'Find your miners', description: 'Scan your network, or type the IP address of a miner.' },
  { label: 'Pool', title: 'Connect your pool', description: 'MinerSentinel reads your statistics from your solo pool. You can skip this.' },
  { label: 'Alerts', title: 'Set one alert channel', description: 'Get a message when a miner needs attention. You can skip this.' },
  { label: 'Done', title: 'First data', description: 'The first poll starts by itself.' },
]

export default function SetupGuide() {
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const [devices, setDevices] = useState([])

  const loadDevices = useCallback(async () => {
    try {
      const res = await api.get('/api/devices/')
      setDevices(unwrapList(res.data))
    } catch (err) {
      console.error('Error loading devices:', err)
    }
  }, [])

  useEffect(() => {
    loadDevices()
  }, [loadDevices])

  const next = () => setStep((s) => s + 1)
  const leave = () => {
    dismissSetup()
    navigate('/')
  }
  const current = STEPS[step]

  return (
    <div className="mx-auto max-w-2xl space-y-4 sm:space-y-6">
      <ol className="grid grid-cols-4 gap-2">
        {STEPS.map((s, i) => (
          <li
            key={s.label}
            aria-current={i === step ? 'step' : undefined}
            className={cn(
              'border-t-2 pt-2 text-xs',
              i === step ? 'border-foreground font-medium text-foreground' : 'text-muted-foreground',
            )}
          >
            {i + 1}. {s.label}
          </li>
        ))}
      </ol>

      <Card>
        <CardHeader>
          <CardTitle>{current.title}</CardTitle>
          <CardDescription>{current.description}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {step === 0 && <FindMinersStep devices={devices} onAdded={loadDevices} onNext={next} />}
          {step === 1 && <PoolStep onNext={next} />}
          {step === 2 && <AlertStep onNext={next} />}
          {step === 3 && <FirstDataStep devices={devices} onRefresh={loadDevices} onDone={leave} />}
        </CardContent>
      </Card>

      <div className="flex justify-between gap-2">
        {step > 0 ? (
          <Button variant="ghost" onClick={() => setStep((s) => s - 1)}>
            Back
          </Button>
        ) : (
          <span />
        )}
        {step < 3 && (
          <Button variant="ghost" onClick={leave}>
            Close guide
          </Button>
        )}
      </div>
    </div>
  )
}
