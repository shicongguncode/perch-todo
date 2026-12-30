import React, { useEffect, useRef, useState } from 'react'
import clsx from 'clsx'
import {
  Download,
  FolderOpen,
  Keyboard,
  RefreshCw,
  RotateCcw,
  Upload,
  Volume2,
  X
} from 'lucide-react'
import {
  HOVER_CLOSE_DELAY_MAX_MS,
  HOVER_CLOSE_DELAY_MIN_MS,
  HOVER_CLOSE_DELAY_STEP_MS,
  HOVER_OPEN_DELAY_MAX_MS,
  HOVER_OPEN_DELAY_MIN_MS,
  HOVER_OPEN_DELAY_STEP_MS,
  OPACITY_MAX,
  OPACITY_MIN,
  POMODORO_LONG_BREAK_MAX_MINUTES,
  POMODORO_LONG_BREAK_MIN_MINUTES,
  POMODORO_SHORT_BREAK_MAX_MINUTES,
  POMODORO_SHORT_BREAK_MIN_MINUTES,
  POMODORO_WORK_MAX_MINUTES,
  POMODORO_WORK_MIN_MINUTES,
  REMINDER_OFFSET_PRESETS,
  SOUND_PRESETS,
  THEME_PRESETS,
  type AppSettings,
  type OpenTriggerMode,
  type PomodoroAlarmMode,
  type SoundVolumeLevel,
  type ThemeId,
  type WallpaperThemePalette
} from '@shared/types'
import { normalizeMinutesInput, normalizeReminderOffsets } from '@shared/domain'
import { previewSoundPreset, stopActivePreview } from '../utils/sound'
import { TimePicker } from './TimePicker'

interface SettingsViewProps {
  settings: AppSettings
  wallpaperPalette: WallpaperThemePalette
  dataDir: string
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>
  onRefreshWallpaperTheme: () => Promise<void>
  onSetShortcut: (accelerator: string) => Promise<{ ok: boolean; shortcut: string; error?: string }>
  onResetPosition: () => Promise<void>
  onExportBackup: () => Promise<void>
  onImportBackup: () => Promise<void>
  onOpenDataDir: () => Promise<void>
  onRecordingChange?: (recording: boolean) => void
}

/**
 * 精准复刻 PixelPerch 设置页主题强调色胶囊开关 + 左侧 开/关 文本
 */
const PerchToggle: React.FC<{
  checked: boolean
  onChange: (next: boolean) => void
}> = ({ checked, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="inline-flex shrink-0 cursor-pointer items-center gap-2.5"
  >
    <span className="text-[12px] text-ink/75">{checked ? '开' : '关'}</span>
    <span
      style={checked ? undefined : { backgroundColor: 'var(--perch-toggle-off-bg)' }}
      className={clsx(
        'relative inline-flex h-[22px] w-[42px] items-center rounded-full transition-colors duration-200',
        checked && 'bg-accent'
      )}
    >
      <span
        style={checked ? undefined : { backgroundColor: 'var(--perch-toggle-off-knob)' }}
        className={clsx(
          'inline-block h-[16px] w-[16px] rounded-full transition-transform duration-200',
          checked ? 'translate-x-[23px] bg-accent-fg' : 'translate-x-[3px]'
        )}
      />
    </span>
  </button>
)

/**
 * 精准复刻 PixelPerch 设置页凹陷分段控件 + 选中项底部主题强调色短横线
 */
function PerchSegmented<T extends string | number>({
  options,
  value,
  onChange
}: {
  options: Array<{ label: string; value: T }>
  value: T
  onChange: (val: T) => void
}) {
  return (
    <div className="inline-flex shrink-0 items-center rounded-lg border border-ink/[0.09] bg-control p-[3px]">
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={String(opt.value)}
            type="button"
            onClick={() => onChange(opt.value)}
            className={clsx(
              'relative cursor-pointer rounded-[6px] px-2.5 py-1 text-[11.5px] transition-colors',
              active
                ? 'bg-control-active font-medium text-ink shadow-xs'
                : 'text-ink/55 hover:text-ink/85'
            )}
          >
            <span>{opt.label}</span>
            {active && (
              <span className="absolute right-1/2 bottom-[2px] h-[2.5px] w-3.5 translate-x-1/2 rounded-full bg-accent" />
            )}
          </button>
        )
      })}
    </div>
  )
}

/**
 * 精准复刻 PixelPerch 设置页主题强调色进度填充滑块
 */
const PerchSlider: React.FC<{
  min: number
  max: number
  step: number
  value: number
  disabled?: boolean
  onChange: (next: number) => void
  className?: string
}> = ({ min, max, step, value, disabled = false, onChange, className }) => {
  const ratio = max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 0
  const fillColor = disabled ? 'var(--perch-slider-disabled)' : 'var(--perch-accent)'
  return (
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(Number(e.target.value))}
      style={{
        background: `linear-gradient(to right, ${fillColor} 0%, ${fillColor} ${ratio}%, var(--perch-slider-track) ${ratio}%, var(--perch-slider-track) 100%)`
      }}
      className={clsx('perch-slider w-full', className)}
    />
  )
}

const WORK_MINUTE_PRESETS = [15, 25, 35, 45] as const
const SHORT_BREAK_MINUTE_PRESETS = [3, 5, 10] as const
const LONG_BREAK_MINUTE_PRESETS = [15, 20, 30] as const
const LONG_BREAK_INTERVAL_PRESETS = [2, 3, 4, 5, 6] as const

/**
 * 番茄时长自定义分钟输入框：
 * - 支持完整退格清空与连续输入，避免受控 number 输入框清空弹回
 * - 合法范围内实时生效，失焦或按 Enter 时钳制边界，空串恢复原值
 * - 支持上下方向键 ±1 分钟微调，按 Esc 取消并恢复聚焦前原值
 */
const PerchMinutesInput: React.FC<{
  value: number
  min: number
  max: number
  presets: readonly number[]
  ariaLabel: string
  title: string
  onChange: (next: number) => void
}> = ({ value, min, max, presets, ariaLabel, title, onChange }) => {
  const [draft, setDraft] = useState<string>(String(value))
  const [focused, setFocused] = useState(false)
  const valueAtFocusRef = useRef<number>(value)
  const skipNextBlurCommitRef = useRef(false)

  useEffect(() => {
    if (!focused) {
      setDraft(String(value))
    }
  }, [value, focused])

  const parsedRaw = draft.trim() === '' ? null : Number(draft.trim())
  const isOutOfRange =
    focused && parsedRaw !== null && Number.isFinite(parsedRaw) && (parsedRaw < min || parsedRaw > max)
  const isCustomActive = !presets.includes(value)

  const commitDraft = (rawText: string) => {
    const clamped = normalizeMinutesInput(rawText, min, max)
    if (clamped === null) {
      setDraft(String(value))
      return
    }
    setDraft(String(clamped))
    if (clamped !== value) {
      onChange(clamped)
    }
  }

  return (
    <input
      type="text"
      inputMode="numeric"
      maxLength={3}
      value={draft}
      aria-label={ariaLabel}
      title={title}
      onFocus={(e) => {
        valueAtFocusRef.current = value
        skipNextBlurCommitRef.current = false
        setFocused(true)
        e.currentTarget.select()
      }}
      onChange={(e) => {
        const cleaned = e.target.value
          .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
          .replace(/\D/g, '')
          .slice(0, 3)
        setDraft(cleaned)
        if (!cleaned) return
        const n = Number(cleaned)
        if (Number.isInteger(n) && n >= min && n <= max && n !== value) {
          onChange(n)
        }
      }}
      onBlur={() => {
        setFocused(false)
        if (skipNextBlurCommitRef.current) {
          skipNextBlurCommitRef.current = false
          return
        }
        commitDraft(draft)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          e.stopPropagation()
          skipNextBlurCommitRef.current = true
          commitDraft(draft)
          e.currentTarget.blur()
        } else if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          e.nativeEvent.stopPropagation()
          skipNextBlurCommitRef.current = true
          const revertVal = valueAtFocusRef.current
          setDraft(String(revertVal))
          if (revertVal !== value) {
            onChange(revertVal)
          }
          e.currentTarget.blur()
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault()
          const base = normalizeMinutesInput(draft, min, max) ?? value
          const delta = e.key === 'ArrowUp' ? 1 : -1
          const next = Math.max(min, Math.min(max, base + delta))
          setDraft(String(next))
          if (next !== value) {
            onChange(next)
          }
        }
      }}
      className={clsx(
        'w-11 shrink-0 rounded-lg border bg-control px-1.5 py-1 text-center font-mono text-[11.5px] tabular-nums outline-none transition-colors',
        isOutOfRange
          ? 'border-amber-400/70 text-warn'
          : isCustomActive
            ? 'border-accent/55 text-accent-text focus:border-accent/85'
            : 'border-ink/12 text-accent-text focus:border-accent/65'
      )}
    />
  )
}

function keyEventToAccelerator(e: KeyboardEvent): string | null {
  const modifiers: string[] = []
  if (e.ctrlKey) modifiers.push('CommandOrControl')
  if (e.altKey) modifiers.push('Alt')
  if (e.shiftKey) modifiers.push('Shift')

  const rawKey = e.key
  if (['Control', 'Alt', 'Shift', 'Meta'].includes(rawKey)) return null
  if (modifiers.length === 0) return null

  let normalizedKey = ''
  if (/^[a-zA-Z0-9]$/.test(rawKey)) {
    normalizedKey = rawKey.toUpperCase()
  } else if (/^F([1-9]|1[0-2])$/.test(rawKey)) {
    normalizedKey = rawKey.toUpperCase()
  } else if (rawKey === ' ') {
    normalizedKey = 'Space'
  } else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(rawKey)) {
    normalizedKey = rawKey.replace('Arrow', '')
  } else {
    return null
  }

  return [...modifiers, normalizedKey].join('+')
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  wallpaperPalette,
  dataDir,
  onUpdateSettings,
  onRefreshWallpaperTheme,
  onSetShortcut,
  onResetPosition,
  onExportBackup,
  onImportBackup,
  onOpenDataDir,
  onRecordingChange
}) => {
  const [recordingShortcut, setRecordingShortcut] = useState(false)
  const [shortcutError, setShortcutError] = useState<string | null>(null)
  const [refreshingWallpaper, setRefreshingWallpaper] = useState(false)

  useEffect(() => {
    onRecordingChange?.(recordingShortcut)
    if (!recordingShortcut) return

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()

      if (e.key === 'Escape') {
        setRecordingShortcut(false)
        setShortcutError(null)
        return
      }

      const accel = keyEventToAccelerator(e)
      if (!accel) return

      setRecordingShortcut(false)
      void onSetShortcut(accel).then((res) => {
        if (!res.ok) {
          setShortcutError(res.error || '快捷键设置失败')
        } else {
          setShortcutError(null)
        }
      })
    }

    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [recordingShortcut, onSetShortcut, onRecordingChange])

  const handleSelectTheme = (themeId: ThemeId) => {
    void onUpdateSettings({ theme: themeId })
  }

  const handleRefreshWallpaper = async () => {
    if (refreshingWallpaper) return
    setRefreshingWallpaper(true)
    try {
      await onRefreshWallpaperTheme()
    } finally {
      window.setTimeout(() => setRefreshingWallpaper(false), 320)
    }
  }

  return (
    <div className="perch-scroll flex-1 space-y-2.5 overflow-y-auto px-3.5 pb-4">
      <div className="px-0.5 pt-0.5">
        <h2 className="text-[15px] font-semibold tracking-tight text-ink">PerchTodo 设置</h2>
        <p className="text-[11px] text-ink/48">外观配色、悬浮行为、提醒通道与番茄节奏</p>
      </div>

      {/* 1. 外观主题（复刻 PixelPerch 11 套主题色卡 + 窗口不透明度） */}
      <div className="perch-card space-y-3 rounded-xl px-3.5 py-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[13px] font-semibold text-ink">外观</div>
            <div className="mt-0.5 text-[11px] text-ink/48">
              切换悬浮面板与迷你胶囊配色（点击实时生效）
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleRefreshWallpaper()}
            title="重新采样当前 Windows 桌面壁纸主色"
            className={clsx(
              'inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[11px] transition',
              settings.theme === 'wallpaper'
                ? 'border-accent/45 bg-accent/14 text-accent-text hover:bg-accent/22'
                : 'border-ink/10 bg-control text-ink/60 hover:border-ink/20 hover:text-ink/90'
            )}
          >
            <RefreshCw className={clsx('h-3 w-3', refreshingWallpaper && 'animate-spin')} />
            刷新壁纸色
          </button>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {THEME_PRESETS.map((preset) => {
            const active = settings.theme === preset.id
            const isWallpaper = preset.id === 'wallpaper'
            const cardBg = isWallpaper ? wallpaperPalette.swatchBg : preset.swatchBg
            const dotColor = isWallpaper ? wallpaperPalette.accent : preset.swatchDot
            const activeRingColor = isWallpaper ? wallpaperPalette.accent : preset.swatchDot

            return (
              <button
                key={preset.id}
                type="button"
                data-theme-swatch={preset.id}
                aria-pressed={active}
                onClick={() => handleSelectTheme(preset.id)}
                style={{
                  background: cardBg,
                  borderColor: active
                    ? activeRingColor
                    : preset.isLight
                      ? 'rgba(15, 23, 42, 0.16)'
                      : preset.isGlass
                        ? 'rgba(255, 255, 255, 0.24)'
                        : 'rgba(255, 255, 255, 0.1)',
                  boxShadow: active
                    ? `0 0 0 1px ${activeRingColor}, 0 4px 12px rgba(0, 0, 0, 0.28)`
                    : undefined
                }}
                className={clsx(
                  'group relative flex cursor-pointer flex-col justify-between rounded-[10px] border px-2.5 pt-2.5 pb-2 text-left transition-all duration-150 hover:brightness-110 active:scale-[0.98]'
                )}
              >
                {/* PixelPerch 同款迷你胶囊预览条 + 强调色圆点 */}
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    style={{ backgroundColor: preset.swatchPill }}
                    className="h-[6.5px] w-[34px] rounded-full opacity-90"
                  />
                  <span
                    style={{
                      backgroundColor: dotColor,
                      boxShadow: `0 0 6px ${dotColor}`
                    }}
                    className="h-[7px] w-[7px] shrink-0 rounded-full"
                  />
                </div>

                {/* 主题名称 */}
                <span
                  className={clsx(
                    'mt-2.5 block truncate text-[11px] leading-none font-medium',
                    preset.isLight ? 'text-[#181C24]' : 'text-[#F3F4F6]'
                  )}
                >
                  {preset.label}
                </span>
              </button>
            )
          })}
        </div>

        {/* 不透明度（仅作用于背景表面，对齐 PixelPerch 体验） */}
        <div className="border-t border-ink/[0.06] pt-3">
          <div className="flex items-center justify-between text-[12.5px]">
            <div>
              <div className="font-medium text-ink/90">不透明度</div>
              <div className="mt-0.5 text-[11px] text-ink/48">
                越低，越能看到悬浮面板和胶囊后面的内容
              </div>
            </div>
            <span className="shrink-0 font-mono text-[12px] text-accent-text tabular-nums">
              {Math.round(settings.opacity * 100)}%
            </span>
          </div>
          <PerchSlider
            min={Math.round(OPACITY_MIN * 100)}
            max={Math.round(OPACITY_MAX * 100)}
            step={1}
            value={Math.round(settings.opacity * 100)}
            onChange={(val) => void onUpdateSettings({ opacity: val / 100 })}
            className="mt-2"
          />
        </div>

        {/* 收起时不透明（对齐 PixelPerch 外观设置） */}
        <div className="flex items-center justify-between gap-3 border-t border-ink/[0.06] pt-3">
          <div className="min-w-0">
            <div className="text-[12.5px] font-medium text-ink/90">收起时不透明</div>
            <div className="mt-0.5 text-[11px] text-ink/48">
              收起为顶部胶囊时保持纯色，后方窗口不会透出
            </div>
          </div>
          <PerchToggle
            checked={settings.opaqueWhenCollapsed}
            onChange={(v) => void onUpdateSettings({ opaqueWhenCollapsed: v })}
          />
        </div>
      </div>

      {/* 2. 悬浮行为（对齐 PixelPerch 行为设置体验） */}
      <div className="perch-card space-y-3 rounded-xl px-3.5 py-3">
        <div>
          <div className="text-[13px] font-semibold text-ink">悬浮行为</div>
          <div className="mt-0.5 text-[11px] text-ink/48">
            控制顶部胶囊展开方式、鼠标移出隐藏与响应速度
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-ink/[0.06] pt-3">
          <div className="min-w-0">
            <div className="text-[12.5px] font-medium text-ink/92">打开面板</div>
            <div className="mt-0.5 text-[11px] text-ink/48">
              将光标置于顶部胶囊上，或点击它
            </div>
          </div>
          <PerchSegmented<OpenTriggerMode>
            value={settings.openTriggerMode}
            onChange={(val) => void onUpdateSettings({ openTriggerMode: val })}
            options={[
              { label: '悬停', value: 'hover' },
              { label: '点击', value: 'click' }
            ]}
          />
        </div>

        <div
          className={clsx(
            'border-t border-ink/[0.06] pt-3 transition-opacity',
            settings.openTriggerMode !== 'hover' && 'opacity-45'
          )}
        >
          <div className="flex items-center justify-between gap-2 text-[12.5px]">
            <div>
              <div className="font-medium text-ink/90">悬停后打开</div>
              <div className="mt-0.5 text-[11px] text-ink/48">
                {settings.openTriggerMode === 'hover'
                  ? '指针停留在胶囊多久后展开'
                  : '点击模式下不生效'}
              </div>
            </div>
            <span className="shrink-0 font-mono text-[12px] text-accent-text tabular-nums">
              {settings.hoverOpenDelayMs} ms
            </span>
          </div>
          <PerchSlider
            min={HOVER_OPEN_DELAY_MIN_MS}
            max={HOVER_OPEN_DELAY_MAX_MS}
            step={HOVER_OPEN_DELAY_STEP_MS}
            value={settings.hoverOpenDelayMs}
            disabled={settings.openTriggerMode !== 'hover'}
            onChange={(val) => void onUpdateSettings({ hoverOpenDelayMs: val })}
            className="mt-2"
          />
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-ink/[0.06] pt-3">
          <div className="min-w-0">
            <div className="text-[12.5px] font-medium text-ink/92">鼠标移出自动隐藏</div>
            <div className="mt-0.5 text-[11px] text-ink/48">
              未钉住时移出面板自动收起回胶囊（编辑草稿与弹窗期间保护不误关）
            </div>
          </div>
          <PerchToggle
            checked={settings.autoHideOnMouseLeave}
            onChange={(next) => void onUpdateSettings({ autoHideOnMouseLeave: next })}
          />
        </div>

        <div
          className={clsx(
            'border-t border-ink/[0.06] pt-3 transition-opacity',
            !settings.autoHideOnMouseLeave && 'opacity-45'
          )}
        >
          <div className="flex items-center justify-between gap-2 text-[12.5px]">
            <div>
              <div className="font-medium text-ink/90">离开后关闭</div>
              <div className="mt-0.5 text-[11px] text-ink/48">
                {settings.autoHideOnMouseLeave
                  ? '光标离开面板后等待收起的缓冲时长'
                  : '开启移出自动隐藏后生效'}
              </div>
            </div>
            <span className="shrink-0 font-mono text-[12px] text-accent-text tabular-nums">
              {settings.hoverCloseDelayMs} ms
            </span>
          </div>
          <PerchSlider
            min={HOVER_CLOSE_DELAY_MIN_MS}
            max={HOVER_CLOSE_DELAY_MAX_MS}
            step={HOVER_CLOSE_DELAY_STEP_MS}
            value={settings.hoverCloseDelayMs}
            disabled={!settings.autoHideOnMouseLeave}
            onChange={(val) => void onUpdateSettings({ hoverCloseDelayMs: val })}
            className="mt-2"
          />
        </div>

        {/* 全局唤起快捷键（支持自定义录制与一键关闭） */}
        <div className="border-t border-ink/[0.06] pt-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[12.5px] font-medium text-ink/92">全局唤起快捷键</div>
              <div className="mt-0.5 text-[11px] text-ink/48">
                任意应用下快速展开或收起悬浮面板
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setShortcutError(null)
                  setRecordingShortcut((prev) => !prev)
                }}
                title={
                  settings.globalShortcut
                    ? '点击重新录制快捷键'
                    : '点击录制并启用全局快捷键'
                }
                className={clsx(
                  'inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[12px] font-medium transition',
                  recordingShortcut
                    ? 'border-accent bg-accent/18 text-accent-text'
                    : settings.globalShortcut
                      ? 'border-ink/12 bg-control text-ink/88 hover:border-ink/22'
                      : 'border-ink/[0.09] bg-control text-ink/45 hover:border-ink/22 hover:text-ink/80'
                )}
              >
                <Keyboard className="h-3.5 w-3.5" />
                {recordingShortcut
                  ? '请按下组合键...'
                  : settings.globalShortcut || '已关闭'}
              </button>
              {settings.globalShortcut && !recordingShortcut && (
                <button
                  type="button"
                  onClick={() => {
                    setShortcutError(null)
                    void onSetShortcut('')
                  }}
                  title="关闭全局快捷键"
                  className="inline-flex cursor-pointer items-center gap-0.5 rounded-lg border border-ink/[0.09] bg-control px-2 py-1 text-[11.5px] text-ink/55 transition hover:border-ink/22 hover:text-ink"
                >
                  <X className="h-3 w-3" />
                  关闭
                </button>
              )}
            </div>
          </div>
          {shortcutError && (
            <p className="mt-1.5 text-[11px] text-danger">{shortcutError}</p>
          )}
        </div>
      </div>

      {/* 3. 开机自启 & 悬浮窗位置 */}
      <div className="perch-card space-y-3 rounded-xl px-3.5 py-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-[13px] font-medium text-ink/92">开机自动启动</div>
            <div className="mt-0.5 text-[11px] text-ink/48">登录 Windows 时静默驻留顶部胶囊</div>
          </div>
          <PerchToggle
            checked={settings.autoLaunch}
            onChange={(next) => void onUpdateSettings({ autoLaunch: next })}
          />
        </div>

        <div className="flex items-center justify-between border-t border-ink/[0.06] pt-2.5">
          <span className="text-[12px] text-ink/60">悬浮窗位置</span>
          <button
            type="button"
            onClick={() => void onResetPosition()}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-ink/[0.07] px-2.5 py-1 text-[11.5px] text-ink/82 transition hover:bg-ink/14"
          >
            <RotateCcw className="h-3 w-3" />
            重置默认顶边位置
          </button>
        </div>
      </div>

      {/* 4. 到期提醒配置 */}
      <div className="perch-card space-y-3 rounded-xl px-3.5 py-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[13px] font-medium text-ink/92">默认每日提醒时间</div>
            <div className="mt-0.5 text-[11px] text-ink/48">仅设置截止日期时的提醒时刻</div>
          </div>
          <TimePicker
            value={settings.defaultDailyReminderTime}
            onChange={(nextTime) => {
              if (nextTime) {
                void onUpdateSettings({ defaultDailyReminderTime: nextTime })
              }
            }}
            allowClear={false}
            variant="settings"
            title="选择仅设置截止日期时的默认每日提醒时刻"
          />
        </div>

        <div className="border-t border-ink/[0.06] pt-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[13px] font-medium text-ink/92">新建待办默认提醒</div>
              <div className="mt-0.5 text-[11px] text-ink/48">
                为带截止日期的新任务自动预选（支持多选，仅影响新建待办）
              </div>
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void onUpdateSettings({ defaultReminderOffsets: [] })}
              className={clsx(
                'relative cursor-pointer rounded-lg border px-2.5 py-1 text-[11.5px] transition',
                settings.defaultReminderOffsets.length === 0
                  ? 'border-accent/60 bg-control-active font-medium text-ink'
                  : 'border-ink/[0.09] bg-control text-ink/55 hover:text-ink/85'
              )}
            >
              <span>无</span>
              {settings.defaultReminderOffsets.length === 0 && (
                <span className="absolute right-1/2 bottom-[2px] h-[2.5px] w-3.5 translate-x-1/2 rounded-full bg-accent" />
              )}
            </button>

            {REMINDER_OFFSET_PRESETS.map((preset) => {
              const active = settings.defaultReminderOffsets.includes(preset.minutes)
              return (
                <button
                  key={preset.minutes}
                  type="button"
                  onClick={() => {
                    const next = active
                      ? settings.defaultReminderOffsets.filter((m) => m !== preset.minutes)
                      : normalizeReminderOffsets([...settings.defaultReminderOffsets, preset.minutes])
                    void onUpdateSettings({ defaultReminderOffsets: next })
                  }}
                  className={clsx(
                    'relative cursor-pointer rounded-lg border px-2.5 py-1 text-[11.5px] transition',
                    active
                      ? 'border-accent/55 bg-control-active font-medium text-ink'
                      : 'border-ink/[0.09] bg-control text-ink/55 hover:text-ink/85'
                  )}
                >
                  <span>{preset.shortLabel}</span>
                  {active && (
                    <span className="absolute right-1/2 bottom-[2px] h-[2.5px] w-3.5 translate-x-1/2 rounded-full bg-accent" />
                  )}
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-ink/[0.06] pt-3">
          <div className="flex items-center gap-2">
            <div>
              <div className="text-[13px] font-medium text-ink/92">提示音效</div>
              <div className="mt-0.5 text-[11px] text-ink/48">到期提醒与番茄/休息到点播放合成提示音</div>
            </div>
            <button
              type="button"
              onClick={() =>
                previewSoundPreset(
                  settings.soundPreset,
                  settings.pomodoroAlarmMode,
                  settings.soundVolume
                )
              }
              title="试听当前提示音"
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md bg-ink/[0.07] text-accent-text transition hover:bg-accent/20"
            >
              <Volume2 className="h-3.5 w-3.5" />
            </button>
          </div>
          <PerchToggle
            checked={settings.soundEnabled}
            onChange={(next) => {
              if (!next) {
                stopActivePreview()
              }
              void onUpdateSettings({ soundEnabled: next })
            }}
          />
        </div>

        <div
          className={clsx(
            'space-y-3 border-t border-ink/[0.06] pt-3 transition-opacity',
            !settings.soundEnabled && 'pointer-events-none opacity-45'
          )}
        >
          <div>
            <div className="text-[12.5px] font-medium text-ink/90">提示音色</div>
            <div className="mt-0.5 text-[11px] text-ink/48">
              {SOUND_PRESETS.find((p) => p.id === settings.soundPreset)?.description ??
                '点击即可切换音色并实时试听'}
            </div>
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              {SOUND_PRESETS.map((preset) => {
                const active = settings.soundPreset === preset.id
                return (
                  <button
                    key={preset.id}
                    type="button"
                    title={preset.description}
                    onClick={() => {
                      if (!active) {
                        void onUpdateSettings({ soundPreset: preset.id })
                      }
                      if (settings.soundEnabled) {
                        previewSoundPreset(
                          preset.id,
                          settings.pomodoroAlarmMode,
                          settings.soundVolume
                        )
                      }
                    }}
                    className={clsx(
                      'relative cursor-pointer rounded-lg border px-2 py-1.5 text-center text-[11.5px] transition',
                      active
                        ? 'border-accent/55 bg-control-active font-medium text-ink'
                        : 'border-ink/[0.09] bg-control text-ink/58 hover:text-ink/88'
                    )}
                  >
                    <span>{preset.label}</span>
                    {active && (
                      <span className="absolute right-1/2 bottom-[2px] h-[2.5px] w-3.5 translate-x-1/2 rounded-full bg-accent" />
                    )}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[12.5px] font-medium text-ink/90">到点响铃模式</div>
              <div className="mt-0.5 text-[11px] text-ink/48">
                持续闹钟前 3 声渐强唤醒、每 4.2 秒柔和轻鸣（适合闭眼冥想/离桌，最长 60 秒）
              </div>
            </div>
            <PerchSegmented<PomodoroAlarmMode>
              value={settings.pomodoroAlarmMode}
              onChange={(mode) => {
                void onUpdateSettings({ pomodoroAlarmMode: mode })
                if (settings.soundEnabled) {
                  previewSoundPreset(settings.soundPreset, mode, settings.soundVolume)
                }
              }}
              options={[
                { label: '轻柔单次', value: 'once' },
                { label: '持续闹钟', value: 'alarm' }
              ]}
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[12.5px] font-medium text-ink/90">提示音量</div>
              <div className="mt-0.5 text-[11px] text-ink/48">点击即可试听当前音量大小</div>
            </div>
            <PerchSegmented<SoundVolumeLevel>
              value={settings.soundVolume}
              onChange={(vol) => {
                void onUpdateSettings({ soundVolume: vol })
                if (settings.soundEnabled) {
                  previewSoundPreset(settings.soundPreset, settings.pomodoroAlarmMode, vol)
                }
              }}
              options={[
                { label: '低', value: 'low' },
                { label: '中', value: 'medium' },
                { label: '高', value: 'high' }
              ]}
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-ink/[0.06] pt-3">
          <div>
            <div className="text-[13px] font-medium text-ink/92">Windows 原生系统通知</div>
            <div className="mt-0.5 text-[11px] text-ink/48">双通道兜底提醒，不抢当前焦点</div>
          </div>
          <PerchToggle
            checked={settings.systemNotificationEnabled}
            onChange={(next) => void onUpdateSettings({ systemNotificationEnabled: next })}
          />
        </div>
      </div>

      {/* 5. 番茄钟时长配置 */}
      <div className="perch-card space-y-3 rounded-xl px-3.5 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[13px] font-medium text-ink/92">专注时长（分钟）</div>
            <div className="mt-0.5 text-[11px] text-ink/48">
              单轮番茄标准倒计时（支持 {POMODORO_WORK_MIN_MINUTES}~{POMODORO_WORK_MAX_MINUTES} 自定义）
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <PerchSegmented
              value={settings.pomodoroWorkMinutes}
              onChange={(val) => void onUpdateSettings({ pomodoroWorkMinutes: val })}
              options={WORK_MINUTE_PRESETS.map((m) => ({ label: String(m), value: m }))}
            />
            <PerchMinutesInput
              value={settings.pomodoroWorkMinutes}
              min={POMODORO_WORK_MIN_MINUTES}
              max={POMODORO_WORK_MAX_MINUTES}
              presets={WORK_MINUTE_PRESETS}
              ariaLabel="自定义专注时长（分钟）"
              title={`自定义专注分钟数 (${POMODORO_WORK_MIN_MINUTES}~${POMODORO_WORK_MAX_MINUTES})`}
              onChange={(next) => void onUpdateSettings({ pomodoroWorkMinutes: next })}
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-ink/[0.06] pt-3">
          <div className="min-w-0">
            <div className="text-[12.5px] font-medium text-ink/90">短休时长（分钟）</div>
            <div className="mt-0.5 text-[11px] text-ink/48">
              单轮结束后短暂放松（支持 {POMODORO_SHORT_BREAK_MIN_MINUTES}~{POMODORO_SHORT_BREAK_MAX_MINUTES} 自定义）
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <PerchSegmented
              value={settings.pomodoroShortBreakMinutes}
              onChange={(val) => void onUpdateSettings({ pomodoroShortBreakMinutes: val })}
              options={SHORT_BREAK_MINUTE_PRESETS.map((m) => ({ label: String(m), value: m }))}
            />
            <PerchMinutesInput
              value={settings.pomodoroShortBreakMinutes}
              min={POMODORO_SHORT_BREAK_MIN_MINUTES}
              max={POMODORO_SHORT_BREAK_MAX_MINUTES}
              presets={SHORT_BREAK_MINUTE_PRESETS}
              ariaLabel="自定义短休时长（分钟）"
              title={`自定义短休分钟数 (${POMODORO_SHORT_BREAK_MIN_MINUTES}~${POMODORO_SHORT_BREAK_MAX_MINUTES})`}
              onChange={(next) => void onUpdateSettings({ pomodoroShortBreakMinutes: next })}
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-ink/[0.06] pt-3">
          <div className="min-w-0">
            <div className="text-[12.5px] font-medium text-ink/90">长休时长（分钟）</div>
            <div className="mt-0.5 text-[11px] text-ink/48">
              多轮专注后深度恢复（支持 {POMODORO_LONG_BREAK_MIN_MINUTES}~{POMODORO_LONG_BREAK_MAX_MINUTES} 自定义）
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <PerchSegmented
              value={settings.pomodoroLongBreakMinutes}
              onChange={(val) => void onUpdateSettings({ pomodoroLongBreakMinutes: val })}
              options={LONG_BREAK_MINUTE_PRESETS.map((m) => ({ label: String(m), value: m }))}
            />
            <PerchMinutesInput
              value={settings.pomodoroLongBreakMinutes}
              min={POMODORO_LONG_BREAK_MIN_MINUTES}
              max={POMODORO_LONG_BREAK_MAX_MINUTES}
              presets={LONG_BREAK_MINUTE_PRESETS}
              ariaLabel="自定义长休时长（分钟）"
              title={`自定义长休分钟数 (${POMODORO_LONG_BREAK_MIN_MINUTES}~${POMODORO_LONG_BREAK_MAX_MINUTES})`}
              onChange={(next) => void onUpdateSettings({ pomodoroLongBreakMinutes: next })}
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-ink/[0.06] pt-3">
          <div className="min-w-0">
            <div className="text-[12.5px] font-medium text-ink/90">长休触发间隔</div>
            <div className="mt-0.5 text-[11px] text-ink/48">每完成几轮完整番茄推荐长休</div>
          </div>
          <PerchSegmented
            value={settings.pomodoroLongBreakInterval}
            onChange={(val) => void onUpdateSettings({ pomodoroLongBreakInterval: val })}
            options={LONG_BREAK_INTERVAL_PRESETS.map((n) => ({ label: `${n}轮`, value: n }))}
          />
        </div>
      </div>

      {/* 6. 绿色便携数据备份 */}
      <div className="perch-card rounded-xl px-3.5 py-3">
        <div className="text-[13px] font-medium text-ink/92">绿色便携数据存储</div>
        <div className="mt-0.5 truncate font-mono text-[10.5px] text-ink/45" title={dataDir}>
          {dataDir ? `${dataDir}\\store.json` : './data/store.json'}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void onExportBackup()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-ink/[0.07] px-2.5 py-1.5 text-[11.5px] text-ink/88 transition hover:bg-ink/14"
          >
            <Download className="h-3.5 w-3.5 text-accent-text" />
            导出 JSON 备份
          </button>
          <button
            type="button"
            onClick={() => void onImportBackup()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-ink/[0.07] px-2.5 py-1.5 text-[11.5px] text-ink/88 transition hover:bg-ink/14"
          >
            <Upload className="h-3.5 w-3.5 text-accent-text" />
            导入恢复
          </button>
          <button
            type="button"
            onClick={() => void onOpenDataDir()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-ink/[0.07] px-2.5 py-1.5 text-[11.5px] text-ink/82 transition hover:bg-ink/14"
          >
            <FolderOpen className="h-3.5 w-3.5 text-ink/55" />
            打开目录
          </button>
        </div>
      </div>
    </div>
  )
}
