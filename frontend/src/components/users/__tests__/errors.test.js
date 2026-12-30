import { readErrors } from '@/components/users/errors'
import { describe, expect, it } from 'vitest'

describe('readErrors', () => {
  it('says what to do when the server refuses the origin', () => {
    const error = { response: { status: 403, data: { detail: 'CSRF Failed: Origin checking failed - x' } } }
    const { message } = readErrors(error)
    expect(message).toContain('CSRF_TRUSTED_ORIGINS')
    expect(message).not.toContain('Origin checking failed')
  })
})
