// Draws the app icon (three rising bars and a coin) in the sizes phones ask for.
// Run with `npm run icons` after changing the drawing.

import { mkdir, writeFile } from 'node:fs/promises'
import sharp from 'sharp'

const BLUE = '#1b64be'

/** `scale` shrinks the drawing towards the centre, for icons the phone crops to a circle. */
const drawing = (scale) => `
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
    <rect x="104" y="272" width="80" height="136" rx="16" fill="#ffffff" opacity="0.75"/>
    <rect x="216" y="208" width="80" height="200" rx="16" fill="#ffffff" opacity="0.9"/>
    <rect x="328" y="136" width="80" height="272" rx="16" fill="#ffffff"/>
    <circle cx="160" cy="156" r="56" fill="#fbb315"/>
    <circle cx="160" cy="156" r="30" fill="none" stroke="#c98a00" stroke-width="10"/>
  </g>`

const svg = (corner, scale) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="${corner}" fill="${BLUE}"/>${drawing(scale)}</svg>\n`

const rounded = svg(112, 1)
const fullBleed = svg(0, 0.82)

const png = (source, size, file) => sharp(Buffer.from(source), { density: 300 }).resize(size, size).png().toFile(file)

await mkdir('public/icons', { recursive: true })
await writeFile('src/app/icon.svg', rounded)
await png(rounded, 192, 'public/icons/icon-192.png')
await png(rounded, 512, 'public/icons/icon-512.png')
await png(fullBleed, 512, 'public/icons/maskable-512.png')
await png(fullBleed, 180, 'src/app/apple-icon.png')
console.log('Icons written')
