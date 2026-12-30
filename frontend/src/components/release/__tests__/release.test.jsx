import WhatsNewDialog from '@/components/release/WhatsNewDialog'
import { APP_VERSION, initReleaseNotes } from '@/lib/release'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import releaseFile from '../../../lib/release.json'
import { parseLatestRelease } from '../../../../scripts/release-notes.mjs'

const repoFile = (name) => readFileSync(path.resolve(__dirname, '../../../../..', name), 'utf8')

describe('release metadata', () => {
  it('release.json matches the latest CHANGELOG release', () => {
    expect(releaseFile).toEqual(parseLatestRelease(repoFile('CHANGELOG.md')))
  })

  it('README badge and Umbrel manifest show the same version', () => {
    expect(repoFile('README.md')).toContain(`badge/version-${APP_VERSION}-`)
    expect(repoFile('umbrel/umbrel-app.yml')).toContain(`version: "${APP_VERSION}"`)
  })

  it('skips unreleased entries and strips issue references', () => {
    const release = parseLatestRelease(
      '## [Unreleased]\n- not yet\n\n## [2.0.0] - 2030-01-01\n\nSummary.\n\n### Fixed\n\n- **A** — b (#1, GH-2).\n\n## [1.0.0]\n- old\n',
    )
    expect(release).toEqual({
      version: '2.0.0',
      date: '2030-01-01',
      summary: 'Summary.',
      sections: [{ title: 'Fixed', items: ['**A** — b.'] }],
    })
  })
})

describe('WhatsNewDialog', () => {
  const title = `What's new in ${APP_VERSION}`

  it('stays closed on a fresh browser, also after the first login', () => {
    initReleaseNotes()
    localStorage.setItem('sessionToken', 'session-active')
    initReleaseNotes()
    render(<WhatsNewDialog />)
    expect(screen.queryByText(title)).not.toBeInTheDocument()
  })

  it('shows once after an update', async () => {
    localStorage.setItem('releaseNotesSeen', '0.0.1')
    initReleaseNotes()
    const first = render(<WhatsNewDialog />)
    expect(screen.getByText(title)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Got it' }))
    expect(screen.queryByText(title)).not.toBeInTheDocument()
    first.unmount()

    render(<WhatsNewDialog />)
    expect(screen.queryByText(title)).not.toBeInTheDocument()
  })

  it('shows to a browser used before release notes existed', () => {
    localStorage.setItem('sessionToken', 'session-active')
    initReleaseNotes()
    localStorage.removeItem('sessionToken')
    render(<WhatsNewDialog />)
    expect(screen.getByText(title)).toBeInTheDocument()
  })
})
