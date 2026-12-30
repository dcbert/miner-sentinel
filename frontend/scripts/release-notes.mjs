import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const CHANGELOG = new URL('../../CHANGELOG.md', import.meta.url)
// Committed because the Docker build context is frontend/ and cannot read CHANGELOG.md
const OUTPUT = new URL('../src/lib/release.json', import.meta.url)

const plainText = (text) =>
  text
    .replace(/\s*\((?:(?:GH-|#)\d+(?:,\s*)?)+\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .trim()

export function parseLatestRelease(changelog) {
  const release = { version: null, date: null, summary: '', sections: [] }
  let section = null
  for (const line of changelog.split('\n')) {
    if (line.startsWith('## ')) {
      if (release.version) break
      const heading = line.match(/^## \[(\d+\.\d+\.\d+)\](?:\s*-\s*(\S+))?/)
      if (heading) {
        release.version = heading[1]
        release.date = heading[2] ?? null
      }
    } else if (!release.version || !line.trim()) {
      continue
    } else if (line.startsWith('### ')) {
      section = { title: line.slice(4).trim(), items: [] }
      release.sections.push(section)
    } else if (line.startsWith('- ')) {
      section?.items.push(plainText(line.slice(2)))
    } else if (section?.items.length) {
      section.items[section.items.length - 1] += ` ${plainText(line)}`
    } else if (!section) {
      release.summary = `${release.summary} ${plainText(line)}`.trim()
    }
  }
  if (!release.version) throw new Error('CHANGELOG.md has no released version heading')
  return release
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const next = `${JSON.stringify(parseLatestRelease(readFileSync(CHANGELOG, 'utf8')), null, 2)}\n`
  if (!process.argv.includes('--check')) {
    writeFileSync(OUTPUT, next)
  } else if (readFileSync(OUTPUT, 'utf8') !== next) {
    console.error('src/lib/release.json is out of date: run "npm run release-notes" in frontend/')
    process.exit(1)
  }
}
