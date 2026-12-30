import release from './release.json'
import { TIME_RANGE_STORAGE_KEY } from './timeRange'

export const RELEASE = release
export const APP_VERSION = release.version
export const VERSION_LABEL = `v${APP_VERSION}${import.meta.env.DEV ? '-dev' : ''}`

const SEEN_KEY = 'releaseNotesSeen'
const UNSEEN = 'unseen'
// Left behind by earlier use of the app in this browser
const PRIOR_USE_KEYS = ['sessionToken', 'vite-ui-theme', TIME_RANGE_STORAGE_KEY]

// Must run before the first login, which would make a new browser look used
export function initReleaseNotes() {
  if (localStorage.getItem(SEEN_KEY) !== null) return
  const usedBefore = PRIOR_USE_KEYS.some((key) => localStorage.getItem(key) !== null)
  localStorage.setItem(SEEN_KEY, usedBefore ? UNSEEN : APP_VERSION)
}

export function hasUnseenReleaseNotes() {
  const seen = localStorage.getItem(SEEN_KEY)
  return seen !== null && seen !== APP_VERSION
}

export function markReleaseNotesSeen() {
  localStorage.setItem(SEEN_KEY, APP_VERSION)
}
