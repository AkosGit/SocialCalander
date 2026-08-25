// Shared test helper (M2 T6, D10). This Node runtime ships an experimental global
// `localStorage` (on by default — see `node --help`'s `--localstorage-file`) that is a
// non-functional stub unless a backing file path is configured, and it shadows jsdom's own
// working Storage implementation. Any test that renders a SectionCard (which persists its
// open/closed state to localStorage) needs a working Storage.
//
// Feature-detected: a no-op wherever localStorage already works (a properly configured
// environment or a real browser); installs a minimal in-memory polyfill only when the native
// one is broken. Call it once at the top of a test file, before any render, so a
// `beforeEach(() => localStorage.clear())` behaves as documented.
//
// D10 note: this is deliberately NOT wired into vitest.setup.ts / global config — moving the
// probe to a global setup would run it for all test files and could multiply the cosmetic
// `--localstorage-file` STDERR warning (roll-up T5-M2). Import it only where it's needed.
export function installWorkingLocalStorageIfBroken(): void {
  try {
    localStorage.setItem('__probe__', '1')
    localStorage.removeItem('__probe__')
    return
  } catch {
    // fall through: native localStorage is present but broken — install the polyfill below.
  }
  class MemoryStorage {
    #store = new Map<string, string>()
    getItem(key: string) {
      return this.#store.has(key) ? this.#store.get(key)! : null
    }
    setItem(key: string, value: string) {
      this.#store.set(key, String(value))
    }
    removeItem(key: string) {
      this.#store.delete(key)
    }
    clear() {
      this.#store.clear()
    }
  }
  Object.defineProperty(globalThis, 'localStorage', {
    value: new MemoryStorage(),
    configurable: true,
    writable: true,
  })
}
