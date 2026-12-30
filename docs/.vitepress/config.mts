import { defineConfig } from 'vitepress'

// GitHub Pages serves the site under /miner-sentinel/. With a custom domain, build with DOCS_BASE=/
const base = process.env.DOCS_BASE ?? '/miner-sentinel/'

export default defineConfig({
  title: 'MinerSentinel',
  description: 'Self-hosted monitoring for home Bitcoin miners: Bitaxe, NerdQAxe, NMAxe, NerdNOS and Avalon.',
  base,
  lang: 'en',
  cleanUrls: true,
  lastUpdated: true,
  ignoreDeadLinks: 'localhostLinks',
  head: [['link', { rel: 'icon', type: 'image/svg+xml', href: `${base}logo.svg` }]],
  themeConfig: {
    logo: '/logo.svg',
    search: { provider: 'local' },
    nav: [
      { text: 'Get started', link: '/getting-started/' },
      { text: 'Miners', link: '/miners/' },
      { text: 'Troubleshooting', link: '/troubleshooting' },
      { text: 'Reference', link: '/reference/configuration' },
    ],
    sidebar: [
      {
        text: 'Getting started',
        items: [
          { text: 'Overview', link: '/getting-started/' },
          { text: 'Install on Umbrel', link: '/getting-started/umbrel' },
          { text: 'Install with Docker', link: '/getting-started/docker' },
          { text: 'First login and first miner', link: '/getting-started/first-miner' },
        ],
      },
      {
        text: 'Using MinerSentinel',
        items: [
          { text: 'Dashboards', link: '/guide/dashboards' },
          { text: 'Metrics', link: '/guide/metrics' },
          { text: 'Activity and Advisor', link: '/guide/activity' },
          { text: 'Device controls', link: '/guide/controls' },
          { text: 'Pools', link: '/guide/pools' },
          { text: 'Alerts', link: '/guide/alerts' },
        ],
      },
      {
        text: 'Miners',
        items: [
          { text: 'Supported miners', link: '/miners/' },
          { text: 'Bitaxe and NerdQAxe', link: '/miners/bitaxe' },
          { text: 'NMAxe', link: '/miners/nmaxe' },
          { text: 'NerdNOS', link: '/miners/nerdnos' },
          { text: 'Avalon (Nano 3, 3S, Q)', link: '/miners/avalon' },
        ],
      },
      { text: 'Troubleshooting', link: '/troubleshooting' },
      {
        text: 'Reference',
        items: [
          { text: 'Configuration', link: '/reference/configuration' },
          { text: 'Maintenance and upgrades', link: '/reference/maintenance' },
          { text: 'API', link: '/reference/api' },
          { text: 'Architecture', link: '/reference/architecture' },
        ],
      },
      {
        text: 'Contributing',
        items: [
          { text: 'Development setup', link: '/contributing/' },
          { text: 'Adding a miner make', link: '/contributing/adding-a-miner' },
          { text: 'Design rules', link: '/contributing/design' },
        ],
      },
    ],
    socialLinks: [{ icon: 'github', link: 'https://github.com/dcbert/miner-sentinel' }],
    editLink: {
      pattern: 'https://github.com/dcbert/miner-sentinel/edit/main/docs/:path',
      text: 'Edit this page on GitHub',
    },
    footer: {
      message: 'MIT License',
      copyright: 'MinerSentinel contributors',
    },
  },
})
