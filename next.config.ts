import type { NextConfig } from 'next'

const config: NextConfig = {
  env: {
    // Names the offline cache after this build, so a new version replaces the old files.
    NEXT_PUBLIC_BUILD_ID: String(Date.now()),
    // The browser only needs to know whether accounts exist; the settings themselves stay on the server.
    NEXT_PUBLIC_ACCOUNTS:
      process.env.DATABASE_URL && process.env.NEON_AUTH_BASE_URL && process.env.NEON_AUTH_COOKIE_SECRET ? 'on' : 'off',
  },

  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
    ]
  },
}

export default config
