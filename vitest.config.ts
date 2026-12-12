import { defineConfig } from 'vitest/config'

// One runner, five groups. `npm test` runs all but stress, which is on demand and nightly.
export default defineConfig({
  test: {
    // Tests never share a temporary folder or a module's state.
    restoreMocks: true,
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
