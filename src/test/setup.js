// Global test setup, loaded once before the suite (see vite.config.js → test.setupFiles).
// Adds the @testing-library/jest-dom matchers (toBeInTheDocument, toHaveTextContent, …)
// and clears the rendered DOM between tests so components don't leak into each other.
import '@testing-library/jest-dom/vitest'
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

afterEach(() => {
  cleanup()
})
