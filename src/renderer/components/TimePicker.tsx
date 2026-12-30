import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import clsx from 'clsx'
import { Clock } from 'lucide-react'
import { isTimePassedToday, normalizeTimeInput } from '@shared/domain'
import { TIME_PRESETS } from '@shared/types'

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'))
const MINUTE_STEPS = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'))

interface TimePickerProps {
  value: string // '' 或 'HH:mm'
  onChange: (nextTime: string) => void
  now?: Date
  allowClear?: boolean
  showTomorrowRolloverHint?: boolean
  variant?: 'chip' | 'compact' | 'settings'
  placeholder?: string
  title?: string
  onOpenChange?: (open: boolean) => void
}

function splitTime(value: string): { hour: string | null; minute: string | null } {
  const normalized = normalizeTimeInput(value)
  if (!normalized) return { hour: null, minute: null }
  const [hour, minute] = normalized.split(':')
  return { hour, minute }
}

function scrollChildToCenter(container: HTMLDivElement | null, selector: string) {
  if (!container) return
  const item = container.querySelector(selector) as HTMLElement | null
  if (!item) return
  const itemRect = item.getBoundingClientRect()
  const containerRect = container.getBoundingClientRect()
  const relativeTop = itemRect.top - containerRect.top + container.scrollTop
  const targetTop = relativeTop - container.clientHeight / 2 + itemRect.height / 2
  container.scrollTop = Math.max(0, targetTop)
}

export const TimePicker: React.FC<TimePickerProps> = ({
  value,
  onChange,
  now,
  allowClear = false,
  showTomorrowRolloverHint = false,
  variant = 'chip',
  placeholder = '时间',
  title,
  onOpenChange
}) => {
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const popoverRef = useRef<HTMLDivElement | null>(null)
  const hourListRef = useRef<HTMLDivElement | null>(null)
  const minuteListRef = useRef<HTMLDivElement | null>(null)

  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 100, left: 100 })
  const [draftText, setDraftText] = useState(value)
  const [inputError, setInputError] = useState<string | null>(null)

  const normalizedValue = useMemo(() => normalizeTimeInput(value) ?? '', [value])
  const { hour: selectedHour, minute: selectedMinute } = useMemo(
    () => splitTime(normalizedValue),
    [normalizedValue]
  )

  const draftTextRef = useRef(draftText)
  draftTextRef.current = draftText
  const normalizedValueRef = useRef(normalizedValue)
  normalizedValueRef.current = normalizedValue
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const onOpenChangeRef = useRef(onOpenChange)
  onOpenChangeRef.current = onOpenChange

  const setOpenSafe = (next: boolean) => {
    setOpen(next)
    onOpenChangeRef.current?.(next)
    if (!next) {
      setInputError(null)
    }
  }

  useEffect(() => {
    if (!open) {
      setDraftText(normalizedValue)
      setInputError(null)
    }
  }, [normalizedValue, open])

  // 打开时智能定位（不超出 480×610 透明窗口边界）并自动居中滚动到当前时/分
  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return
    const rect = triggerRef.current.getBoundingClientRect()
    const popW = 252
    const popH = popoverRef.current?.offsetHeight || 344
    const marginX = 16
    const marginY = 14

    let left = rect.left
    if (left + popW > window.innerWidth - marginX) {
      left = Math.max(marginX, window.innerWidth - popW - marginX)
    }
    if (left < marginX) left = marginX

    let top = rect.bottom + 6
    if (top + popH > window.innerHeight - marginY) {
      const aboveTop = rect.top - popH - 6
      top = aboveTop >= marginY ? aboveTop : Math.max(marginY, window.innerHeight - popH - marginY)
    }

    setPos({ top: Math.round(top), left: Math.round(left) })
  }, [open, Boolean(inputError)])

  useLayoutEffect(() => {
    if (!open) return
    const fallbackHour = String((now ?? new Date()).getHours()).padStart(2, '0')
    const targetHour = selectedHour ?? fallbackHour
    scrollChildToCenter(hourListRef.current, `[data-hour="${targetHour}"]`)

    if (selectedMinute) {
      const snappedMin = String(Math.floor(Number(selectedMinute) / 5) * 5).padStart(2, '0')
      scrollChildToCenter(minuteListRef.current, `[data-minute="${snappedMin}"]`)
    } else if (minuteListRef.current) {
      minuteListRef.current.scrollTop = 0
    }
  }, [open])

  useEffect(() => {
    if (!open) return

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null
      if (
        (target && triggerRef.current?.contains(target)) ||
        (target && popoverRef.current?.contains(target))
      ) {
        return
      }
      // 点击外部关闭时，若精确框已输入合法新时刻则自动保存
      const trimmed = draftTextRef.current.trim()
      if (trimmed) {
        const parsed = normalizeTimeInput(trimmed)
        if (parsed && parsed !== normalizedValueRef.current) {
          onChangeRef.current(parsed)
        }
      }
      setOpenSafe(false)
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpenSafe(false)
      }
    }

    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open])

  const handleSelectPreset = (presetTime: string) => {
    setDraftText(presetTime)
    setInputError(null)
    onChange(presetTime)
    setOpenSafe(false)
  }

  const handlePickHour = (h: string) => {
    const nextMinute = selectedMinute ?? '00'
    const next = `${h}:${nextMinute}`
    setDraftText(next)
    setInputError(null)
    onChange(next)
  }

  const handlePickMinute = (m: string) => {
    const fallbackHour = String((now ?? new Date()).getHours()).padStart(2, '0')
    const nextHour = selectedHour ?? fallbackHour
    const next = `${nextHour}:${m}`
    setDraftText(next)
    setInputError(null)
    onChange(next)
  }

  const handleClear = () => {
    setDraftText('')
    setInputError(null)
    onChange('')
    setOpenSafe(false)
  }

  const handleConfirm = () => {
    const trimmed = draftText.trim()
    if (!trimmed) {
      if (allowClear) {
        if (normalizedValue !== '') onChange('')
        setOpenSafe(false)
      } else {
        setDraftText(normalizedValue)
        setOpenSafe(false)
      }
      return
    }

    const parsed = normalizeTimeInput(trimmed)
    if (!parsed) {
      setInputError('请输入 00:00 ~ 23:59')
      return
    }

    setInputError(null)
    setDraftText(parsed)
    if (parsed !== normalizedValue) {
      onChange(parsed)
    }
    setOpenSafe(false)
  }

  const tooltipText =
    title ||
    (allowClear
      ? '选择常用时段或自定义时刻；留空按设置页默认每日提醒时间作为基准'
      : '点击选择常用时段或自定义时刻')

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          if (!open) {
            setDraftText(normalizedValue)
            setInputError(null)
          }
          setOpenSafe(!open)
        }}
        title={tooltipText}
        className={clsx(
          'inline-flex cursor-pointer items-center transition outline-none',
          variant === 'chip' &&
            clsx(
              'gap-1 rounded-md px-2 py-0.5 text-[11px]',
              normalizedValue
                ? 'bg-accent/18 text-accent-text hover:bg-accent/26'
                : 'bg-ink/[0.05] text-ink/60 hover:bg-ink/10 hover:text-ink/90'
            ),
          variant === 'compact' &&
            'w-[78px] justify-center gap-1 rounded-md border border-ink/12 bg-popover-inset px-1.5 py-1 text-[11px] text-ink hover:border-ink/22 focus:border-accent/60',
          variant === 'settings' &&
            'gap-1.5 rounded-lg border border-ink/12 bg-control px-2.5 py-1 text-[12px] text-ink hover:border-ink/22 focus:border-accent/60'
        )}
      >
        <Clock
          className={clsx(
            'shrink-0',
            variant === 'settings' ? 'h-3.5 w-3.5 text-accent-text' : 'h-3 w-3',
            variant === 'chip' && !normalizedValue && 'opacity-70',
            variant === 'compact' && 'text-ink/45'
          )}
        />
        <span className={clsx(normalizedValue && 'font-mono tabular-nums')}>
          {normalizedValue || placeholder}
        </span>
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            data-interactive-surface="true"
            data-perch-popover="true"
            data-time-popover="true"
            style={{ top: pos.top, left: pos.left }}
            onClick={(e) => e.stopPropagation()}
            className="perch-popover animate-perch-panel fixed z-[60] w-[252px] overflow-hidden rounded-[14px] p-2.5 backdrop-blur-md"
          >
            {/* 头部：标题 + 清空(可选) + 确定 */}
            <div className="mb-2 flex items-center justify-between px-0.5">
              <span className="text-[11.5px] font-medium text-ink/85">选择时间</span>
              <div className="flex items-center gap-1.5">
                {allowClear && (normalizedValue || draftText.trim()) && (
                  <button
                    type="button"
                    onClick={handleClear}
                    className="cursor-pointer rounded-md px-1.5 py-0.5 text-[10.5px] text-ink/50 transition hover:bg-ink/8 hover:text-ink/90"
                  >
                    清空
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleConfirm}
                  className="cursor-pointer rounded-md bg-accent/18 px-2 py-0.5 text-[10.5px] font-medium text-accent-text transition hover:bg-accent/28"
                >
                  确定
                </button>
              </div>
            </div>

            {/* 上半区：6 档常用时段快捷预设（2 列 × 3 行，点选即生效并关闭） */}
            <div className="grid grid-cols-2 gap-1.5">
              {TIME_PRESETS.map((preset) => {
                const active = normalizedValue === preset.time
                const rollsTomorrow = Boolean(
                  showTomorrowRolloverHint && now && isTimePassedToday(preset.time, now)
                )
                return (
                  <button
                    key={preset.time}
                    type="button"
                    onClick={() => handleSelectPreset(preset.time)}
                    title={
                      rollsTomorrow
                        ? `今天 ${preset.time} 已过，选择后将自动设为明天 ${preset.time}`
                        : `${preset.label} ${preset.time}`
                    }
                    className={clsx(
                      'flex cursor-pointer items-center justify-between rounded-lg border px-2 py-1.5 text-[11.5px] transition',
                      active
                        ? 'border-accent/55 bg-accent/18 text-accent-text'
                        : 'border-ink/[0.06] bg-ink/[0.04] text-ink/82 hover:border-ink/14 hover:bg-ink/[0.08] hover:text-ink'
                    )}
                  >
                    <span className="inline-flex items-center gap-1">
                      <span>{preset.label}</span>
                      {rollsTomorrow && (
                        <span className="rounded bg-amber-500/14 px-1 py-[0.5px] text-[9.5px] leading-tight text-warn">
                          明
                        </span>
                      )}
                    </span>
                    <span
                      className={clsx(
                        'font-mono text-[11px] tabular-nums',
                        active ? 'text-accent-text' : 'text-ink/52'
                      )}
                    >
                      {preset.time}
                    </span>
                  </button>
                )
              })}
            </div>

            {/* 中间区：5 分钟步进双列快选（小时 00~23 + 分钟 00~55） */}
            <div className="mt-2.5 border-t border-ink/[0.06] pt-2">
              <div className="mb-1 grid grid-cols-2 gap-1.5 px-1 text-center text-[10px] text-ink/42">
                <span>小时</span>
                <span>分钟</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <div
                  ref={hourListRef}
                  className="perch-scroll relative h-[120px] space-y-0.5 overflow-y-auto rounded-lg border border-ink/[0.06] bg-popover-inset p-1"
                >
                  {HOURS.map((h) => {
                    const active = selectedHour === h
                    return (
                      <button
                        key={h}
                        type="button"
                        data-hour={h}
                        onClick={() => handlePickHour(h)}
                        className={clsx(
                          'flex w-full cursor-pointer items-center justify-center rounded-md py-1 font-mono text-[11.5px] tabular-nums transition',
                          active
                            ? 'bg-accent/22 font-semibold text-accent-text'
                            : 'text-ink/75 hover:bg-ink/[0.07] hover:text-ink'
                        )}
                      >
                        {h}
                      </button>
                    )
                  })}
                </div>

                <div
                  ref={minuteListRef}
                  className="perch-scroll relative h-[120px] space-y-0.5 overflow-y-auto rounded-lg border border-ink/[0.06] bg-popover-inset p-1"
                >
                  {MINUTE_STEPS.map((m) => {
                    const active = selectedMinute === m
                    return (
                      <button
                        key={m}
                        type="button"
                        data-minute={m}
                        onClick={() => handlePickMinute(m)}
                        className={clsx(
                          'flex w-full cursor-pointer items-center justify-center rounded-md py-1 font-mono text-[11.5px] tabular-nums transition',
                          active
                            ? 'bg-accent/22 font-semibold text-accent-text'
                            : 'text-ink/75 hover:bg-ink/[0.07] hover:text-ink'
                        )}
                      >
                        {m}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            {/* 底部区：HH:mm 精确输入框（支持键盘任意分钟，回车生效） */}
            <div className="mt-2 border-t border-ink/[0.06] pt-2">
              <div className="flex items-center gap-2">
                <span className="shrink-0 text-[11px] text-ink/48">精确</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={draftText}
                  onChange={(e) => {
                    setDraftText(e.target.value)
                    if (inputError) setInputError(null)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      e.stopPropagation()
                      handleConfirm()
                    }
                  }}
                  placeholder="如 14:17"
                  className={clsx(
                    'min-w-0 flex-1 rounded-md border bg-popover-inset px-2 py-1 font-mono text-[11.5px] text-ink placeholder-ink/32 outline-none tabular-nums transition',
                    inputError
                      ? 'border-[#F43F5E]/80 focus:border-[#F43F5E]'
                      : 'border-ink/12 focus:border-accent/60'
                  )}
                />
              </div>
              {inputError && (
                <p className="mt-1 text-[10.5px] text-danger">{inputError}</p>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  )
}
