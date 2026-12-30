import { THEME_PRESETS, type ThemeId, type WallpaperThemePalette } from './types'

const VALID_THEME_IDS = new Set<string>(THEME_PRESETS.map((t) => t.id))

export function normalizeThemeId(value: unknown, fallback: ThemeId = 'graphite'): ThemeId {
  if (typeof value === 'string' && VALID_THEME_IDS.has(value)) {
    return value as ThemeId
  }
  return fallback
}

export const DEFAULT_WALLPAPER_PALETTE: WallpaperThemePalette = {
  surfaceTop: '#2a2a40',
  surfaceMid: '#303049',
  surfaceBottom: '#373754',
  capsuleTop: '#2a2a40',
  capsuleBottom: '#34344f',
  cardBg: '#3f3f5f',
  controlBg: '#202033',
  controlActiveBg: '#414166',
  popoverBg: 'rgba(42, 42, 65, 0.96)',
  popoverInsetBg: 'rgba(30, 30, 48, 0.94)',
  sliderThumbBorder: '#373754',
  accent: '#8c92ff',
  swatchBg: '#2d2d45',
  source: 'fallback',
  updatedAt: ''
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) return [0, 0, l]

  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = 0
  if (max === rn) {
    h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60
  } else if (max === gn) {
    h = ((bn - rn) / d + 2) * 60
  } else {
    h = ((rn - gn) / d + 4) * 60
  }
  return [h, s, l]
}

function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360
  const sat = clamp(s, 0, 1)
  const lig = clamp(l, 0, 1)
  const c = (1 - Math.abs(2 * lig - 1)) * sat
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1))
  const m = lig - c / 2

  let r = 0
  let g = 0
  let b = 0
  if (hue < 60) {
    r = c
    g = x
  } else if (hue < 120) {
    r = x
    g = c
  } else if (hue < 180) {
    g = c
    b = x
  } else if (hue < 240) {
    g = x
    b = c
  } else if (hue < 300) {
    r = x
    b = c
  } else {
    r = c
    b = x
  }

  const toHex = (val: number) =>
    Math.round(clamp((val + m) * 255, 0, 255))
      .toString(16)
      .padStart(2, '0')
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '')
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/**
 * 将 Electron nativeImage.toBitmap() 在 Windows 下输出的 BGRA 字节序转为 RGBA
 */
export function bgraToRgba(bgra: Uint8Array): Uint8Array {
  const rgba = new Uint8Array(bgra.length)
  for (let i = 0; i + 3 < bgra.length; i += 4) {
    rgba[i] = bgra[i + 2]
    rgba[i + 1] = bgra[i + 1]
    rgba[i + 2] = bgra[i]
    rgba[i + 3] = bgra[i + 3]
  }
  return rgba
}

/**
 * 从缩略壁纸 RGBA 像素提取一套深色柔和基底 + 高对比强调色
 */
export function deriveWallpaperPaletteFromRgba(
  rgba: Uint8Array,
  nowIso: string = new Date().toISOString()
): WallpaperThemePalette {
  const pixelCount = Math.floor(rgba.length / 4)
  if (pixelCount <= 0) {
    return { ...DEFAULT_WALLPAPER_PALETTE, updatedAt: nowIso }
  }

  const BIN_COUNT = 24
  const bgWeights = new Float64Array(BIN_COUNT)
  const bgHueSin = new Float64Array(BIN_COUNT)
  const bgHueCos = new Float64Array(BIN_COUNT)
  const bgSatSum = new Float64Array(BIN_COUNT)

  const accentWeights = new Float64Array(BIN_COUNT)
  const accentHueSin = new Float64Array(BIN_COUNT)
  const accentHueCos = new Float64Array(BIN_COUNT)
  const accentSatSum = new Float64Array(BIN_COUNT)

  let chromaticWeightTotal = 0

  for (let i = 0; i < pixelCount; i += 1) {
    const offset = i * 4
    const a = rgba[offset + 3]
    if (a < 128) continue

    const r = rgba[offset]
    const g = rgba[offset + 1]
    const b = rgba[offset + 2]
    const [h, s, l] = rgbToHsl(r, g, b)

    // 跳过极暗或极亮噪点像素
    if (l < 0.05 || l > 0.95) continue

    const bin = Math.floor((h % 360) / (360 / BIN_COUNT)) % BIN_COUNT
    const rad = (h * Math.PI) / 180
    const sinH = Math.sin(rad)
    const cosH = Math.cos(rad)

    // 背景主色偏好中低亮度、具备一定色相面积的区域
    const bgW = (0.25 + s * 1.1) * (1 - Math.abs(l - 0.42) * 0.9)
    if (bgW > 0) {
      bgWeights[bin] += bgW
      bgHueSin[bin] += sinH * bgW
      bgHueCos[bin] += cosH * bgW
      bgSatSum[bin] += s * bgW
    }

    // 强调色偏好高饱和、明度适中的点睛色
    if (s >= 0.14) {
      const accW = s * s * Math.max(0.15, 1 - Math.abs(l - 0.54) * 1.35)
      accentWeights[bin] += accW
      accentHueSin[bin] += sinH * accW
      accentHueCos[bin] += cosH * accW
      accentSatSum[bin] += s * accW
      chromaticWeightTotal += accW
    }
  }

  // 若整张壁纸近似纯灰白黑，平滑回退默认深靛紫配色
  if (chromaticWeightTotal < 0.5) {
    return {
      ...DEFAULT_WALLPAPER_PALETTE,
      source: 'wallpaper',
      updatedAt: nowIso
    }
  }

  let bestBgBin = 0
  let bestAccentBin = 0
  for (let b = 1; b < BIN_COUNT; b += 1) {
    if (bgWeights[b] > bgWeights[bestBgBin]) bestBgBin = b
    if (accentWeights[b] > accentWeights[bestAccentBin]) bestAccentBin = b
  }

  const computeBinHue = (sinVal: number, cosVal: number, binIndex: number): number => {
    if (Math.abs(sinVal) < 1e-6 && Math.abs(cosVal) < 1e-6) {
      return binIndex * (360 / BIN_COUNT) + 7.5
    }
    return ((Math.atan2(sinVal, cosVal) * 180) / Math.PI + 360) % 360
  }

  const baseHue = computeBinHue(bgHueSin[bestBgBin], bgHueCos[bestBgBin], bestBgBin)
  const baseSatRaw = bgWeights[bestBgBin] > 0 ? bgSatSum[bestBgBin] / bgWeights[bestBgBin] : 0.35
  const baseSat = clamp(baseSatRaw * 0.44, 0.15, 0.34)

  const accentHue = computeBinHue(
    accentHueSin[bestAccentBin],
    accentHueCos[bestAccentBin],
    bestAccentBin
  )
  const accentSatRaw =
    accentWeights[bestAccentBin] > 0
      ? accentSatSum[bestAccentBin] / accentWeights[bestAccentBin]
      : 0.72
  const accentSat = clamp(Math.max(0.68, accentSatRaw * 0.96), 0.68, 0.9)

  // 黄绿色相在相同 L 下视觉更亮，适当压低 L 以保持深色底与深字按钮的高对比舒适度
  const accentLightness =
    accentHue >= 42 && accentHue <= 165 ? 0.66 : accentHue >= 215 && accentHue <= 285 ? 0.73 : 0.69

  const surfaceTop = hslToHex(baseHue, baseSat * 1.02, 0.18)
  const surfaceMid = hslToHex(baseHue, baseSat * 0.98, 0.205)
  const surfaceBottom = hslToHex(baseHue, baseSat * 0.92, 0.23)
  const capsuleTop = hslToHex(baseHue, baseSat * 1.02, 0.18)
  const capsuleBottom = hslToHex(baseHue, baseSat * 0.96, 0.215)
  const cardBg = hslToHex(baseHue, baseSat * 0.92, 0.255)
  const controlBg = hslToHex(baseHue, baseSat * 1.05, 0.14)
  const controlActiveBg = hslToHex(baseHue, baseSat * 0.85, 0.28)
  const popoverHex = hslToHex(baseHue, baseSat * 1.0, 0.185)
  const popoverInsetHex = hslToHex(baseHue, baseSat * 1.02, 0.145)
  const swatchBg = hslToHex(baseHue, baseSat * 1.02, 0.205)
  const accent = hslToHex(accentHue, accentSat, accentLightness)

  return {
    surfaceTop,
    surfaceMid,
    surfaceBottom,
    capsuleTop,
    capsuleBottom,
    cardBg,
    controlBg,
    controlActiveBg,
    popoverBg: hexToRgba(popoverHex, 0.96),
    popoverInsetBg: hexToRgba(popoverInsetHex, 0.94),
    sliderThumbBorder: surfaceBottom,
    accent,
    swatchBg,
    source: 'wallpaper',
    updatedAt: nowIso
  }
}
