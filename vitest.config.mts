import tailwindcss from '@tailwindcss/vite'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'

// One runner, six groups. `npm test` runs all but stress, which is on demand and nightly.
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
      {
        extends: true,
        test: { name: 'unit', include: ['src/**/*.test.ts'], exclude: ['src/**/*.dom.test.ts'] }
      },
      // Code that measures laid-out text (the compile's pages, menus, editor views), in headless
      // Chromium with the app's CSS and fonts. Needs `npx playwright install chromium` once.
      {
        extends: true,
        plugins: [tailwindcss()],
        test: {
          name: 'dom',
          include: ['src/**/*.dom.test.ts'],
          setupFiles: ['tests/support/dom.ts'],
          browser: {
            enabled: true,
            provider: playwright(),
            headless: true,
            instances: [{ browser: 'chromium' }]
          }
        }
      },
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
