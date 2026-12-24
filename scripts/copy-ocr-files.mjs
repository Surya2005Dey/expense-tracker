// Puts the text-reading engine and English language data under public/ocr, so
// receipt scanning is served by this app (no outside CDN, and it can work offline).

import { copyFile, mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
const packageDir = (name) => dirname(require.resolve(`${name}/package.json`))

const files = [
  [join(packageDir('tesseract.js'), 'dist/worker.min.js'), 'public/ocr/worker.min.js'],
  // The browser picks one of these three depending on what its processor supports.
  ...['tesseract-core-lstm', 'tesseract-core-simd-lstm', 'tesseract-core-relaxedsimd-lstm'].map((name) => [
    join(packageDir('tesseract.js-core'), `${name}.wasm.js`),
    `public/ocr/core/${name}.wasm.js`,
  ]),
  [join(packageDir('@tesseract.js-data/eng'), '4.0.0_best_int/eng.traineddata.gz'), 'public/ocr/lang/eng.traineddata.gz'],
]

for (const [from, to] of files) {
  await mkdir(dirname(to), { recursive: true })
  await copyFile(from, to)
}
console.log(`Copied ${files.length} text-reading files to public/ocr`)
