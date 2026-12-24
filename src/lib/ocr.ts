// Reads the text in a photo right here in the browser (Tesseract). The photo is
// not uploaded anywhere. Its files are served from public/ocr by this app.

/** Shrinks a photo and turns it grey, which reads faster and usually better. */
export async function prepareImage(file: Blob, longestSide: number, grey: boolean): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, longestSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const context = canvas.getContext('2d')!
  // A transparent image would otherwise turn black in JPEG.
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  if (grey) context.filter = 'grayscale(1) contrast(1.2)'
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not read that image'))), 'image/jpeg', 0.85),
  )
}

export async function readText(file: Blob, onProgress: (fraction: number) => void): Promise<string> {
  // Loaded on first use, so it does not slow down the rest of the app.
  const { createWorker, OEM } = await import('tesseract.js')
  const image = await prepareImage(file, 1800, true)
  const worker = await createWorker('eng', OEM.LSTM_ONLY, {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr/core',
    langPath: '/ocr/lang',
    // A plain worker (not a blob URL) lets the offline cache serve its files.
    workerBlobURL: false,
    logger: (message) => {
      if (message.status === 'recognizing text') onProgress(message.progress)
    },
  })
  try {
    const { data } = await worker.recognize(image)
    return data.text
  } finally {
    await worker.terminate()
  }
}
