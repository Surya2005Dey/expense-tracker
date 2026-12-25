// The Neon Auth library calls crypto.randomUUID as soon as it loads, and browsers
// only offer it over https or on localhost. Without this, the app would not load at
// all over plain http on a home network. Import it before the library.

const webCrypto = globalThis.crypto
if (webCrypto && !webCrypto.randomUUID) {
  webCrypto.randomUUID = () => {
    const bytes = webCrypto.getRandomValues(new Uint8Array(16))
    bytes[6] = (bytes[6] & 0x0f) | 0x40
    bytes[8] = (bytes[8] & 0x3f) | 0x80
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  }
}
