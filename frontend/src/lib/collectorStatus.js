import api from '@/lib/api'

/** A stopped collector answers 502 or 503, so a failed request is a status too. */
export const fetchCollectorStatus = () =>
  api.get('/api/settings/collector/status/').then(
    (res) => res.data,
    (err) =>
      err.response?.data?.reachable === false ? err.response.data : { reachable: false, status: 'unreachable' },
  )
