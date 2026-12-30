import { computeEffectiveCardAlpha, computeEffectiveSurfaceOpacity } from '@shared/domain'
import { DEFAULT_WALLPAPER_PALETTE } from '@shared/theme'
import { OPACITY_DEFAULT, type ThemeId, type WallpaperThemePalette } from '@shared/types'

const WALLPAPER_CSS_VARS = [
  '--perch-surface-top',
  '--perch-surface-mid',
  '--perch-surface-bottom',
  '--perch-capsule-top',
  '--perch-capsule-bottom',
  '--perch-card-surface',
  '--perch-popover-bg',
  '--perch-popover-inset-bg',
  '--perch-toast-bg',
  '--perch-select-option-bg',
  '--perch-slider-thumb-border',
  '--perch-accent',
  '--perch-accent-text'
] as const

function formatAlphaPercent(alpha: number): string {
  const pct = Math.round(alpha * 1000) / 10
  return `${pct}%`
}

/**
 * 将主题 ID、壁纸动态配色与背景不透明度应用到根文档元素（含 Portal 弹窗同步生效）
 * - 不透明度仅作用于面板/胶囊/卡片背景表面，不淡化文字、图标与按钮
 * - 使用无模糊观感等效曲线，使 85%~96% 档位的厚实度与防透字效果对齐 PixelPerch
 */
export function applyThemeToDocument(
  theme: ThemeId,
  wallpaperPalette: WallpaperThemePalette | null,
  opacity: number = OPACITY_DEFAULT,
  opaqueWhenCollapsed = false
): void {
  const root = document.documentElement
  root.dataset.theme = theme

  const effectiveSurface = computeEffectiveSurfaceOpacity(opacity, OPACITY_DEFAULT)
  const effectiveCard = computeEffectiveCardAlpha(opacity, theme === 'light', OPACITY_DEFAULT)
  const surfacePct = formatAlphaPercent(effectiveSurface)
  const capsulePct = opaqueWhenCollapsed ? '100%' : surfacePct
  const cardPct = formatAlphaPercent(effectiveCard)

  root.style.setProperty('--perch-surface-alpha', surfacePct)
  root.style.setProperty('--perch-capsule-alpha', capsulePct)
  root.style.setProperty('--perch-card-alpha', cardPct)

  if (theme === 'wallpaper') {
    const p = wallpaperPalette ?? DEFAULT_WALLPAPER_PALETTE
    root.style.setProperty('--perch-surface-top', p.surfaceTop)
    root.style.setProperty('--perch-surface-mid', p.surfaceMid)
    root.style.setProperty('--perch-surface-bottom', p.surfaceBottom)
    root.style.setProperty('--perch-capsule-top', p.capsuleTop)
    root.style.setProperty('--perch-capsule-bottom', p.capsuleBottom)
    root.style.setProperty('--perch-card-surface', p.cardBg)
    root.style.setProperty('--perch-popover-bg', p.popoverBg)
    root.style.setProperty('--perch-popover-inset-bg', p.popoverInsetBg)
    root.style.setProperty('--perch-toast-bg', p.popoverInsetBg)
    root.style.setProperty('--perch-select-option-bg', p.surfaceMid)
    root.style.setProperty('--perch-slider-thumb-border', p.sliderThumbBorder)
    root.style.setProperty('--perch-accent', p.accent)
    root.style.setProperty('--perch-accent-text', p.accent)
  } else {
    for (const key of WALLPAPER_CSS_VARS) {
      root.style.removeProperty(key)
    }
  }
}
