const CSRF_MESSAGE =
  'The server refused this request for safety. Reload the page and try again. If that does not help and you '
  + 'use a proxy or tunnel, add the address shown in your browser to CSRF_TRUSTED_ORIGINS on the server.'

/** Field errors and a general message from a rejected user or password request. */
export function readErrors(error, fallback = 'Try again in a moment.') {
  const data = error.response?.data || {}
  const fields = Object.fromEntries(
    Object.entries(data.errors || {}).map(([name, messages]) => [name, [].concat(messages).join(' ')]),
  )
  if (data.detail?.startsWith('CSRF Failed')) return { fields, message: CSRF_MESSAGE }
  const message = Object.keys(fields).length ? '' : data.error || data.detail || fallback
  return { fields, message }
}
