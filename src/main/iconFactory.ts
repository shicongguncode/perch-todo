import { deflateSync } from 'zlib'
import { nativeImage, type NativeImage } from 'electron'

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i += 1) {
    let c = i
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

function crc32(buf: Buffer): number {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type: string, data: Buffer): Buffer {
  const lenBuf = Buffer.alloc(4)
  lenBuf.writeUInt32BE(data.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf])
}

function encodeRgbaPng(width: number, height: number, rgba: Uint8Array): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  const stride = width * 4
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0 // filter none
    const rowStart = y * stride
    raw.set(rgba.subarray(rowStart, rowStart + stride), y * (stride + 1) + 1)
  }

  const compressed = deflateSync(raw, { level: 9 })
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0))
  ])
}

function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const abx = bx - ax
  const aby = by - ay
  const lenSq = abx * abx + aby * aby
  if (lenSq === 0) return Math.hypot(px - ax, py - ay)
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq))
  return Math.hypot(px - (ax + t * abx), py - (ay + t * aby))
}

function blendPixel(
  rgba: Uint8Array,
  idx: number,
  r: number,
  g: number,
  b: number,
  alpha: number
): void {
  const a = Math.max(0, Math.min(1, alpha))
  if (a <= 0) return
  const dstA = rgba[idx + 3] / 255
  const outA = a + dstA * (1 - a)
  if (outA <= 0) return
  rgba[idx] = Math.round((r * a + rgba[idx] * dstA * (1 - a)) / outA)
  rgba[idx + 1] = Math.round((g * a + rgba[idx + 1] * dstA * (1 - a)) / outA)
  rgba[idx + 2] = Math.round((b * a + rgba[idx + 2] * dstA * (1 - a)) / outA)
  rgba[idx + 3] = Math.round(outA * 255)
}

/**
 * 纯 TypeScript 合成 PixelPerch 暗色圆角 + 青色对勾托盘图标（零外部图片依赖）
 */
export function createAppNativeIcon(size = 32): NativeImage {
  const rgba = new Uint8Array(size * size * 4)
  const pad = size * 0.06
  const half = size / 2
  const innerHalf = half - pad
  const radius = size * 0.25

  const strokeWidth = size * 0.085
  const p1 = { x: size * 0.29, y: size * 0.51 }
  const p2 = { x: size * 0.44, y: size * 0.66 }
  const p3 = { x: size * 0.72, y: size * 0.35 }
  const dot = { x: size * 0.5, y: size * 0.81, r: size * 0.055 }

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const cx = x + 0.5
      const cy = y + 0.5
      const idx = (y * size + x) * 4

      // Rounded rect SDF
      const qx = Math.abs(cx - half) - (innerHalf - radius)
      const qy = Math.abs(cy - half) - (innerHalf - radius)
      const sdf =
        Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius

      const bgCoverage = Math.max(0, Math.min(1, 0.5 - sdf))
      if (bgCoverage > 0) {
        const t = y / size
        const r = Math.round(30 + t * 14)
        const g = Math.round(32 + t * 15)
        const b = Math.round(38 + t * 17)
        blendPixel(rgba, idx, r, g, b, bgCoverage)

        // Subtle crisp outer rim
        if (sdf > -1.35 && sdf < 0.35) {
          const rimAlpha = Math.max(0, 1 - Math.abs(sdf + 0.5) / 0.85) * 0.25
          blendPixel(rgba, idx, 255, 255, 255, rimAlpha)
        }
      }

      // Cyan checkmark (#25D0E6)
      const d1 = distToSegment(cx, cy, p1.x, p1.y, p2.x, p2.y)
      const d2 = distToSegment(cx, cy, p2.x, p2.y, p3.x, p3.y)
      const dCheck = Math.min(d1, d2) - strokeWidth / 2
      const checkCoverage = Math.max(0, Math.min(1, 0.65 - dCheck))
      if (checkCoverage > 0) {
        blendPixel(rgba, idx, 37, 208, 230, checkCoverage)
      }

      // Active glow white dot at bottom center
      const dDot = Math.hypot(cx - dot.x, cy - dot.y) - dot.r
      const dotCoverage = Math.max(0, Math.min(1, 0.65 - dDot))
      if (dotCoverage > 0) {
        blendPixel(rgba, idx, 255, 255, 255, dotCoverage * 0.95)
      }
    }
  }

  const png = encodeRgbaPng(size, size, rgba)
  return nativeImage.createFromBuffer(png)
}
