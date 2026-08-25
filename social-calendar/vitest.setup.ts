import '@testing-library/jest-dom/vitest'
// M16.1: jsdom ships no IndexedDB. `fake-indexeddb/auto` installs a spec-compliant in-memory
// implementation globally, with real structured-clone semantics — which is what lets the
// src/data/cache.*.test.ts suites assert on what IndexedDB actually stored rather than on a
// stand-in. (Task 3 adds src/data/cache.payload.test.ts as the payload-shape oracle.)
// Registered globally (unlike src/test/localStorage.ts, whose per-file import exists to avoid
// a Node-specific STDERR warning that does not apply here).
import 'fake-indexeddb/auto'
