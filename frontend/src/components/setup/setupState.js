const DISMISSED_KEY = 'setupGuideDismissed'

export const isSetupDismissed = () => localStorage.getItem(DISMISSED_KEY) === '1'

export const dismissSetup = () => localStorage.setItem(DISMISSED_KEY, '1')

// The server runs in Docker and only sees the container network, so the address the browser used is the best hint
export function suggestSubnet(hostname) {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname || '')
  if (!match) return ''
  const [a, b, c, d] = match.slice(1).map(Number)
  if ([a, b, c, d].some((n) => n > 255)) return ''
  const isPrivate = a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)
  return isPrivate ? `${a}.${b}.${c}.0/24` : ''
}
