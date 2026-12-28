import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Builds one self-contained HTML file, so the app can be hosted anywhere static files are.
export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile()],
  test: { include: ['tests/**/*.test.ts'] },
})
