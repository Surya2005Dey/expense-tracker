import type { NextConfig } from 'next'

const config: NextConfig = {
  // Names the offline cache after this build, so a new version replaces the old files.
  env: { NEXT_PUBLIC_BUILD_ID: String(Date.now()) },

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
