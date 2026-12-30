import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../dialog'

function Harness() {
  const [open, setOpen] = useState(true)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent onClose={() => setOpen(false)}>
        <DialogHeader>
          <DialogTitle>Confirm</DialogTitle>
          <DialogDescription>Are you sure?</DialogDescription>
        </DialogHeader>
        <button>OK</button>
      </DialogContent>
    </Dialog>
  )
}

describe('Dialog', () => {
  it('exposes a labelled dialog role', () => {
    render(<Harness />)
    expect(screen.getByRole('dialog', { name: 'Confirm' })).toBeInTheDocument()
  })

  it('closes on Escape', async () => {
    render(<Harness />)
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('closes with the Close button', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

function Example({ removeOpener = false }) {
  const [open, setOpen] = useState(false)
  const [gone, setGone] = useState(false)
  return (
    <main tabIndex={-1}>
      {!gone && (
        <button type="button" onClick={() => setOpen(true)}>
          Open
        </button>
      )}
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next && removeOpener) setGone(true)
        }}
      >
        <DialogContent>
          <DialogTitle>Title</DialogTitle>
          <DialogDescription>Text</DialogDescription>
          <input autoFocus aria-label="Name" />
        </DialogContent>
      </Dialog>
    </main>
  )
}

describe('dialog focus', () => {
  it('goes back to the button that opened it', async () => {
    render(<Example />)
    const opener = screen.getByRole('button', { name: 'Open' })
    for (let round = 0; round < 2; round += 1) {
      await userEvent.click(opener)
      await userEvent.keyboard('{Escape}')
      await waitFor(() => expect(opener).toHaveFocus())
    }
  })

  it('goes to the page when that button is gone', async () => {
    render(<Example removeOpener />)
    await userEvent.click(screen.getByRole('button', { name: 'Open' }))
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus())
  })
})
