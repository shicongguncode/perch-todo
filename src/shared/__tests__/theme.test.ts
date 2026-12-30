import { describe, expect, it } from 'vitest'
import {
  bgraToRgba,
  DEFAULT_WALLPAPER_PALETTE,
  deriveWallpaperPaletteFromRgba,
  normalizeThemeId
} from '../theme'

function makeSolidRgba(r: number, g: number, b: number, count = 64): Uint8Array {
  const buf = new Uint8Array(count * 4)
  for (let i = 0; i < count; i += 1) {
    buf[i * 4] = r
    buf[i * 4 + 1] = g
    buf[i * 4 + 2] = b
    buf[i * 4 + 3] = 255
  }
  return buf
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16)
  ]
}

describe('theme normalization and wallpaper color extraction', () => {
  it('validates all 11 theme IDs and falls back safely on unknown values', () => {
    expect(normalizeThemeId('wallpaper')).toBe('wallpaper')
    expect(normalizeThemeId('glass')).toBe('glass')
    expect(normalizeThemeId('monochrome')).toBe('monochrome')
    expect(normalizeThemeId('black')).toBe('black')
    expect(normalizeThemeId('graphite')).toBe('graphite')
    expect(normalizeThemeId('light')).toBe('light')
    expect(normalizeThemeId('ocean')).toBe('ocean')
    expect(normalizeThemeId('forest')).toBe('forest')
    expect(normalizeThemeId('sunset')).toBe('sunset')
    expect(normalizeThemeId('rose')).toBe('rose')
    expect(normalizeThemeId('violet')).toBe('violet')
    expect(normalizeThemeId('unknown-theme')).toBe('graphite')
    expect(normalizeThemeId(null)).toBe('graphite')
    expect(normalizeThemeId(123, 'violet')).toBe('violet')
  })

  it('converts BGRA bitmap buffers to RGBA accurately', () => {
    const bgra = new Uint8Array([10, 20, 30, 255, 200, 150, 100, 128])
    const rgba = bgraToRgba(bgra)
    expect(Array.from(rgba)).toEqual([30, 20, 10, 255, 100, 150, 200, 128])
  })

  it('derives dark ocean-tinted surfaces and bright blue accent from a blue wallpaper', () => {
    const rgba = makeSolidRgba(35, 120, 220, 128)
    const palette = deriveWallpaperPaletteFromRgba(rgba, '2026-12-30T14:30:00.000Z')

    expect(palette.source).toBe('wallpaper')
    const [sr, sg, sb] = hexToRgb(palette.surfaceMid)
    // Blue channel dominates dark surface while keeping low luminance for text contrast
    expect(sb).toBeGreaterThan(sr)
    expect(sb).toBeGreaterThan(sg)
    expect(sb).toBeLessThan(95)

    const [ar, , ab] = hexToRgb(palette.accent)
    expect(ab).toBeGreaterThan(ar)
    expect(ab).toBeGreaterThan(170)
  })

  it('derives warm dark surfaces and warm accent from a warm orange-red wallpaper', () => {
    const rgba = makeSolidRgba(235, 105, 45, 128)
    const palette = deriveWallpaperPaletteFromRgba(rgba, '2026-12-30T14:30:00.000Z')

    expect(palette.source).toBe('wallpaper')
    const [sr, , sb] = hexToRgb(palette.surfaceMid)
    expect(sr).toBeGreaterThan(sb)
    expect(sr).toBeLessThan(95)

    const [ar, , ab] = hexToRgb(palette.accent)
    expect(ar).toBeGreaterThan(ab)
    expect(ar).toBeGreaterThan(175)
  })

  it('falls back gracefully on neutral monochrome or empty pixel buffers', () => {
    const empty = deriveWallpaperPaletteFromRgba(new Uint8Array(0), '2026-12-30T14:30:00.000Z')
    expect(empty.source).toBe('fallback')
    expect(empty.accent).toBe(DEFAULT_WALLPAPER_PALETTE.accent)

    const gray = deriveWallpaperPaletteFromRgba(makeSolidRgba(128, 128, 128, 64))
    expect(gray.accent).toBe(DEFAULT_WALLPAPER_PALETTE.accent)
  })
})
