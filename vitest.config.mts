import { defineConfig } from 'vitest/config'

// One runner, five groups. `npm test` runs all but stress, which is on demand and nightly.
export default defineConfig({
  test: {
    // Tests never share a temporary folder or a module's state.
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'html', 'lcov'],
      include: ['src/**/*.{ts,tsx}'],
      // React components, the window and the IPC wiring run only inside Electron: E2E covers them.
      exclude: ['src/**/*.test.ts', 'src/**/*.tsx', 'src/**/*.d.ts', 'src/main/index.ts'],
      // The measured floor (docs/TESTING.md): raise these as coverage grows, never lower them.
      // direction.ts's editor plugin needs a DOM and is covered by the E2E writing tests.
      thresholds: {
        statements: 93,
        branches: 87,
        functions: 92,
        lines: 94,
        // The code that guards the writer's files and the book format.
        'src/main/bookFiles.ts': { statements: 99, branches: 98, functions: 100, lines: 100 },
        'src/main/snapshots.ts': { statements: 97, branches: 94, functions: 100, lines: 99 },
        'src/main/importFiles.ts': { statements: 94, branches: 90, functions: 100, lines: 96 },
        'src/main/searchText.ts': { statements: 100, branches: 88, functions: 100, lines: 100 },
        'src/renderer/src/book/{markdown,saver,wordCount}.ts': { statements: 98, branches: 87 },
        'src/shared/*.ts': { statements: 100, branches: 100, functions: 100, lines: 100 }
      }
    },
    projects: [
      { extends: true, test: { name: 'unit', include: ['src/**/*.test.ts'] } },
      { extends: true, test: { name: 'integration', include: ['tests/integration/**/*.test.ts'] } },
      { extends: true, test: { name: 'contract', include: ['tests/contract/**/*.test.ts'] } },
      { extends: true, test: { name: 'security', include: ['tests/security/**/*.test.ts'] } },
      {
        extends: true,
        test: { name: 'stress', include: ['tests/stress/**/*.test.ts'], testTimeout: 600_000 }
      }
    ]
  }
})
