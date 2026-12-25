import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    // Neon's Next.js helpers import "next/headers" the way Next resolves it, so Vite has to process them.
    server: { deps: { inline: ['@neon/auth'] } },
    environment: 'node',
  },
})
