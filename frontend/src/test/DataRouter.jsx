import { useState } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'

/** A MemoryRouter for pages that need a data router, as useBlocker does. */
export default function DataRouter({ initialEntries, children }) {
  const [router] = useState(() => createMemoryRouter([{ path: '*', element: children }], { initialEntries }))
  return <RouterProvider router={router} />
}
