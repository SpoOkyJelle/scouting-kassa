// Component test with React Testing Library. Renders the ToastProvider with a
// child that triggers a toast, then asserts it shows up in the DOM.
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider, useToast } from './Toast.jsx'

function Trigger() {
  const showToast = useToast()
  return <button onClick={() => showToast('Opgeslagen!')}>toon</button>
}

describe('ToastProvider', () => {
  it('shows a toast message after it is triggered', async () => {
    const user = userEvent.setup()
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    )

    // Nothing shown yet.
    expect(screen.queryByText('Opgeslagen!')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'toon' }))

    expect(screen.getByText('Opgeslagen!')).toBeInTheDocument()
  })
})
