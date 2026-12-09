import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// Component tests (*.test.jsx) run here in a simulated browser (happy-dom).
// Plain logic tests (*.test.js) run on node:test; see "test:unit" in package.json.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'happy-dom',
    include: ['src/**/*.test.jsx'],
    setupFiles: ['src/test/setup.js'],
    restoreMocks: true,
  },
})
