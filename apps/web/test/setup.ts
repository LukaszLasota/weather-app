import { vi } from 'vitest'

// The test environment lays nothing out, and its own observer never reports.
// Here everything is near the screen, so the charts are there at once.
vi.stubGlobal(
  'IntersectionObserver',
  class {
    constructor(private report: (entries: { isIntersecting: boolean }[]) => void) {}
    observe() {
      this.report([{ isIntersecting: true }])
    }
    unobserve() {}
    disconnect() {}
  }
)
