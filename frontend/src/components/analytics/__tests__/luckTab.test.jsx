import LuckTab from '@/components/analytics/LuckTab'
import { beatChance, formatWait, formatWords, periodOdds, yearSentence } from '@/components/analytics/luckText'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

const assumptions = { networkHashrateEhs: 900, btcPrice: 80000, blockRewardBtc: 3.125 }
const share = (difficulty, name, day) => ({
  difficulty,
  device_name: name,
  make: 'bitaxe',
  timestamp: `2026-12-${day}T12:00:00Z`,
})
const topShares = [700, 600, 500, 400, 300, 200, 100].map((d, i) => share(d * 1e9, `Miner ${i}`, 20 - i))
const prediction = { all_time_best_difficulty: 700e9, current_hashrate_ghs: 200000, daily_best_shares: [] }
const fleet = { enabled: 2, online: 2, hashrate_ghs: 100000 }

const renderTab = (props) =>
  render(<LuckTab prediction={prediction} topShares={topShares} fleet={fleet} assumptions={assumptions} {...props} />)

describe('luck wording', () => {
  const perBlock = (ghs) => ghs / 1e9 / 900

  it('writes the yearly chance for small, large and very large fleets', () => {
    expect(yearSentence(perBlock(1000))).toBe('About 1 in 17,100 to find a block this year')
    expect(yearSentence(perBlock(1))).toBe('About 1 in 17.1 million to find a block this year')
    expect(yearSentence(perBlock(15e6))).toBe('About a 58% chance to find a block this year')
    expect(yearSentence(perBlock(100e6))).toBe('About 5.8 blocks expected this year')
    expect(periodOdds(perBlock(100e6), 1)).toBe('1 in 9,000')
  })

  it('writes numbers and waits in words', () => {
    expect(formatWords(385582212000000000)).toBe('386 quadrillion')
    expect(formatWait(30)).toBe('less than a minute')
    expect(formatWait(3600)).toBe('about 1 hour')
    expect(formatWait(165 * 365 * 86400)).toBe('about 165 years')
    expect(beatChance(3600, 36_000_000)).toBe('1 in 10,000')
    expect(beatChance(3600, 7200)).toBe('39%')
  })
})

describe('LuckTab', () => {
  it('counts only the online hashrate and names the record miner', () => {
    renderTab()
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('About 1 in 172 to find a block this year')
    expect(screen.getByText('Miner 0')).toBeInTheDocument()
    expect(within(screen.getByRole('table', { name: 'Next best shares' })).queryByText('Miner 0')).toBeNull()
  })

  it('shows five more shares and the rest on request', async () => {
    const user = userEvent.setup()
    renderTab()
    const rows = () => within(screen.getByRole('table', { name: 'Next best shares' })).getAllByRole('row')
    expect(rows()).toHaveLength(6)
    await user.click(screen.getByRole('button', { name: 'Show all 6' }))
    expect(rows()).toHaveLength(7)
  })

  it('gives no odds when no miner is hashing', () => {
    renderTab({ fleet: { enabled: 2, online: 0, hashrate_ghs: null } })
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('No miner is hashing')
    expect(screen.queryByRole('table', { name: 'Chance to find a block' })).toBeNull()
    expect(screen.queryByText('Chance to beat it')).toBeNull()
  })

  it('draws the history only when the record moved in the range', () => {
    const range = { from: new Date('2026-12-01'), label: 'Last 30 days', hours: 720 }
    const days = (values) => ({
      ...prediction,
      daily_best_shares: values.map((v, i) => ({ date: `2026-12-${10 + i}T00:00:00Z`, best_difficulty: v })),
    })
    const { unmount } = renderTab({ range, prediction: days([700e9, 700e9]) })
    expect(screen.getByText('No new best share in the last 30 days.')).toBeInTheDocument()
    unmount()
    renderTab({ range, prediction: days([300e9, 700e9]) })
    expect(screen.queryByText(/No new best share/)).toBeNull()
  })
})
