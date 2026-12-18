import {
  formatBtc,
  formatDate,
  formatDateTime,
  formatDifficulty,
  formatEfficiency,
  formatEnergy,
  formatHashrate,
  formatMoney,
  formatNumber,
  formatOdds,
  formatPercent,
  formatPower,
  formatRelativeTime,
  formatSatsPerKwh,
  formatShares,
  formatTemp,
  formatTimestamp,
  getFreshnessState,
  parseHashrateString,
  pickBtcUnit,
} from '../formatters'

describe('formatNumber', () => {
  it('returns a dash for missing values', () => {
    expect(formatNumber(null)).toBe('—')
    expect(formatNumber(undefined)).toBe('—')
    expect(formatNumber(Number.NaN)).toBe('—')
  })
  it('formats with decimals', () => {
    expect(formatNumber(1234.567, 2)).toBe('1,234.57')
    expect(formatNumber(0)).toBe('0')
  })
})

describe('formatHashrate', () => {
  it('shows a dash for missing or invalid values', () => {
    expect(formatHashrate(null)).toBe('—')
    expect(formatHashrate(undefined)).toBe('—')
    expect(formatHashrate(-1)).toBe('—')
    expect(formatHashrate('abc')).toBe('—')
  })
  it('keeps zero in the input unit', () => {
    expect(formatHashrate(0)).toBe('0 GH/s')
    expect(formatHashrate(0, 'TH/s')).toBe('0 TH/s')
  })
  it('uses three significant digits and an automatic unit', () => {
    expect(formatHashrate(450.5)).toBe('451 GH/s')
    expect(formatHashrate(2500)).toBe('2.50 TH/s')
    expect(formatHashrate(107106.17)).toBe('107 TH/s')
    expect(formatHashrate(97411.86)).toBe('97.4 TH/s')
    expect(formatHashrate(1500000)).toBe('1.50 PH/s')
    expect(formatHashrate(0.5)).toBe('500 MH/s')
    expect(formatHashrate(999.7)).toBe('1.00 TH/s')
  })
  it('honours an explicit input unit', () => {
    expect(formatHashrate(107.11, 'TH/s')).toBe('107 TH/s')
    expect(formatHashrate(3.2, 'EH/s')).toBe('3.20 EH/s')
    expect(formatHashrate(2000, 'EH/s')).toBe('2000 EH/s')
  })
  it('parses pool display strings', () => {
    expect(formatHashrate('103.2T')).toBe('103 TH/s')
    expect(formatHashrate('466G')).toBe('466 GH/s')
    expect(formatHashrate('450M')).toBe('450 MH/s')
    expect(parseHashrateString('1.5k')).toBe(1500)
    expect(parseHashrateString('x')).toBeNull()
  })
})

describe('formatShares', () => {
  it('formats compact', () => {
    expect(formatShares(500)).toBe('500')
    expect(formatShares(1500)).toBe('1.5K')
    expect(formatShares(2500000)).toBe('2.5M')
    expect(formatShares(null)).toBe('—')
  })
})

describe('formatPower', () => {
  it('uses a space and three significant digits', () => {
    expect(formatPower(null)).toBe('—')
    expect(formatPower(17.66)).toBe('17.7 W')
    expect(formatPower(120)).toBe('120 W')
    expect(formatPower(1000)).toBe('1.00 kW')
    expect(formatPower(1868.1)).toBe('1.87 kW')
    expect(formatPower(0)).toBe('0.00 W')
  })
  it('formatEnergy', () => {
    expect(formatEnergy(44.832)).toBe('44.83 kWh')
    expect(formatEnergy(undefined)).toBe('—')
  })
})

describe('formatTemp', () => {
  it('has a space before the unit', () => {
    expect(formatTemp(null)).toBe('—')
    expect(formatTemp(54.4)).toBe('54 °C')
    expect(formatTemp(54.44, 1)).toBe('54.4 °C')
  })
})

describe('formatDifficulty', () => {
  it('scales with three significant digits', () => {
    expect(formatDifficulty(null)).toBe('—')
    expect(formatDifficulty(0)).toBe('0')
    expect(formatDifficulty(512)).toBe('512')
    expect(formatDifficulty(5e6)).toBe('5.00 M')
    expect(formatDifficulty(3.81e9)).toBe('3.81 G')
    expect(formatDifficulty(888668160000)).toBe('889 G')
    expect(formatDifficulty(1.4e14)).toBe('140 T')
    expect(formatDifficulty('888.67G')).toBe('889 G')
    expect(formatDifficulty('abc')).toBe('—')
  })
})

describe('formatPercent', () => {
  it('uses one decimal by default', () => {
    expect(formatPercent(98.76)).toBe('98.8%')
    expect(formatPercent(98.76, 2)).toBe('98.76%')
    expect(formatPercent(null)).toBe('—')
  })
})

describe('formatMoney / formatBtc', () => {
  it('puts the sign before the symbol', () => {
    expect(formatMoney(-10.2282)).toBe('-$10.23')
    expect(formatMoney(2.3253, 'USD', { signed: true })).toBe('+$2.33')
    expect(formatMoney(1234.5, 'EUR')).toBe('€1,234.50')
    expect(formatMoney(undefined)).toBe('—')
  })
  it('keeps two significant digits for tiny amounts', () => {
    expect(formatMoney(0.0012)).toBe('$0.0012')
    expect(formatMoney(-0.00048)).toBe('-$0.00048')
    expect(formatMoney(0.0054, 'USD', { signed: true })).toBe('+$0.0054')
    expect(formatMoney(0.01)).toBe('$0.01')
    expect(formatMoney(0)).toBe('$0.00')
  })
  it('shows small BTC amounts as sats', () => {
    expect(formatBtc(0.0000507831)).toBe('5,078 sats')
    expect(formatBtc(0.0123)).toBe('0.0123 BTC')
    expect(formatBtc(null)).toBe('—')
  })
  it('keeps one unit across a list', () => {
    const list = [0.0000642, 0.0019, 0.0235]
    expect(pickBtcUnit(list)).toBe('sats')
    expect(list.map((v) => formatBtc(v, pickBtcUnit(list)))).toEqual(['6,420 sats', '190,000 sats', '2,350,000 sats'])
    expect(pickBtcUnit([0.002, 0.05])).toBe('btc')
    expect(formatBtc(0.002, 'btc')).toBe('0.0020 BTC')
    expect(pickBtcUnit([null])).toBe('btc')
  })
  it('formatSatsPerKwh and formatEfficiency', () => {
    expect(formatSatsPerKwh(143.3374)).toBe('143 sats/kWh')
    expect(formatSatsPerKwh(1433.3)).toBe('1,433 sats/kWh')
    expect(formatEfficiency(317.86)).toBe('318 GH/W')
    expect(formatEfficiency(16.543, 'J/TH')).toBe('16.5 J/TH')
    expect(formatEfficiency(undefined)).toBe('—')
  })
})

describe('dates', () => {
  const now = new Date('2026-12-18T12:00:00Z')

  it('formatDateTime and formatDate', () => {
    expect(formatDateTime('2026-12-18T19:46:47Z', 'en-US')).toMatch(/Dec 18, 2026/)
    expect(formatDate('2026-12-18T19:46:47Z', 'en-US')).toBe('Dec 18, 2026')
    expect(formatDateTime(null)).toBe('—')
    expect(formatDate('nope')).toBe('—')
  })
  it('formatTimestamp is relative below 24 h only', () => {
    expect(formatTimestamp(new Date(now.getTime() - 3 * 3600000), now)).toBe('3h ago')
    expect(formatTimestamp(new Date(now.getTime() - 30 * 3600000), now, 'en-US')).toMatch(/Dec 17, 2026/)
    expect(formatTimestamp(undefined, now)).toBe('—')
  })
})

describe('formatRelativeTime / getFreshnessState', () => {
  const now = new Date('2026-03-01T12:00:00Z')

  it('relative time bands', () => {
    expect(formatRelativeTime(new Date(now.getTime() - 5000), now)).toBe('Just now')
    expect(formatRelativeTime(new Date(now.getTime() - 45000), now)).toBe('45s ago')
    expect(formatRelativeTime(new Date(now.getTime() - 5 * 60000), now)).toBe('5m ago')
    expect(formatRelativeTime(new Date(now.getTime() - 3 * 3600000), now)).toBe('3h ago')
    expect(formatRelativeTime(null, now)).toBe(null)
  })

  it('freshness state', () => {
    expect(getFreshnessState(new Date(now.getTime() - 60000), now)).toBe('fresh')
    expect(getFreshnessState(new Date(now.getTime() - 10 * 60000), now)).toBe('aging')
    expect(getFreshnessState(new Date(now.getTime() - 30 * 60000), now)).toBe('stale')
    expect(getFreshnessState(null, now)).toBe('unknown')
  })
})

describe('formatOdds', () => {
  it('writes the odds as 1 in N', () => {
    expect(formatOdds(1 / 7002398, 'per block')).toBe('1 in 7,002,398 per block')
    expect(formatOdds(0.25)).toBe('1 in 4')
  })
  it('never prints scientific notation for tiny odds', () => {
    expect(formatOdds(1e-12, 'per year')).toBe('1 in 1,000,000,000,000 per year')
  })
  it('handles missing, zero and certain values', () => {
    expect(formatOdds(null)).toBe('—')
    expect(formatOdds(0, 'per day')).toBe('—')
    expect(formatOdds(1, 'per day')).toBe('Certain per day')
  })
})
