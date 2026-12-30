import postcss from 'postcss'
import tailwindcss from 'tailwindcss'
import config from '../../tailwind.config.js'

it('theme colours accept an opacity', async () => {
  const { css } = await postcss([
    tailwindcss({ ...config, content: [{ raw: 'bg-muted/50 border-status-critical/30 hover:bg-primary/90 bg-card' }] }),
  ]).process('@tailwind utilities;', { from: undefined })
  for (const name of ['.bg-muted\\/50', '.border-status-critical\\/30', '.hover\\:bg-primary\\/90', '.bg-card']) {
    expect(css).toContain(name)
  }
})
