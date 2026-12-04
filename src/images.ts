import { deflateSync } from 'node:zlib'
import { watermarkText } from '../workspace/src/watermark.ts'

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buf: Buffer) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Buffer) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const name = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])))
  return Buffer.concat([length, name, data, crc])
}

// 5x7 glyphs, leftmost bit is column 0. Enough to paint "FREE TIER".
const GLYPHS: Record<string, number[]> = {
  ' ': [0, 0, 0, 0, 0, 0, 0],
  F: [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b10000],
  R: [0b11110, 0b10001, 0b10001, 0b11110, 0b10100, 0b10010, 0b10001],
  E: [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b11111],
  T: [0b11111, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100],
  I: [0b11111, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b11111]
}

export function watermarkSvg(licenseId: string) {
  const label = watermarkText(licenseId)
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="720" height="140" viewBox="0 0 720 140" role="img" aria-label="${label}">
  <rect width="720" height="140" fill="#1c1915"/>
  <rect x="16" y="16" width="688" height="108" fill="none" stroke="#e6b35a" stroke-width="3"/>
  <text x="36" y="62" fill="#f4f0e6" font-family="Georgia, serif" font-size="28">FREE TIER</text>
  <text x="36" y="98" fill="#e6b35a" font-family="ui-monospace, monospace" font-size="18">${label}</text>
</svg>
`
}

export function watermarkPng(licenseId: string) {
  const width = 220
  const height = 48
  const scale = 3
  const pixels = Buffer.alloc(width * height * 3, 0)
  for (let i = 0; i < pixels.length; i += 3) {
    pixels[i] = 0x1c
    pixels[i + 1] = 0x19
    pixels[i + 2] = 0x15
  }
  const text = 'FREE TIER'
  const originX = 8
  const originY = 12
  for (let charIndex = 0; charIndex < text.length; charIndex++) {
    const glyph = GLYPHS[text[charIndex]] || GLYPHS[' ']
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        if (((glyph[row] >> (4 - col)) & 1) === 0) continue
        for (let sy = 0; sy < scale; sy++) {
          for (let sx = 0; sx < scale; sx++) {
            const x = originX + charIndex * 6 * scale + col * scale + sx
            const y = originY + row * scale + sy
            if (x >= width || y >= height) continue
            const offset = (y * width + x) * 3
            pixels[offset] = 0xe6
            pixels[offset + 1] = 0xb3
            pixels[offset + 2] = 0x5a
          }
        }
      }
    }
  }
  const raw = Buffer.alloc(height * (1 + width * 3))
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 3)
    raw[rowStart] = 0
    pixels.copy(raw, rowStart + 1, y * width * 3, (y + 1) * width * 3)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  const comment = Buffer.from(`Comment\0${watermarkText(licenseId)}`, 'latin1')
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('tEXt', comment),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ])
}
