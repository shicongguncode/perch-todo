import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import clsx from 'clsx'
import { Bell, BellOff, Check, Plus, X } from 'lucide-react'
import {
  formatCustomReminderShort,
  formatLocalDate,
  formatLocalTime,
  formatTodoReminderSummary,
  normalizeCustomReminders,
  normalizeReminderOffsets
} from '@shared/domain'
import { REMINDER_OFFSET_PRESETS } from '@shared/types'
import { TimePicker } from './TimePicker'

interface ReminderPickerProps {
  hasDueDate: boolean
  dueDate: string | null
  reminderOffsets: number[]
  customReminders: string[]
  now: Date
  onChange: (nextOffsets: number[], nextCustomReminders: string[]) => void
  variant?: 'chip' | 'badge' | 'icon'
  title?: string
  onOpenChange?: (open: boolean) => void
}

function getSuggestedCustomTime(now: Date): string {
  const next = new Date(now.getTime() + 30 * 60_000)
  next.setMinutes(Math.ceil(next.getMinutes() / 5) * 5, 0, 0)
  return formatLocalTime(next)
}

export const ReminderPicker: React.FC<ReminderPickerProps> = ({
  hasDueDate,
  dueDate,
  reminderOffsets,
  customReminders,
  now,
  onChange,
  variant = 'chip',
  title,
  onOpenChange
}) => {
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const popoverRef = useRef<HTMLDivElement | null>(null)
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 100, left: 100 })
  const [addingCustom, setAddingCustom] = useState(false)
  const [customDate, setCustomDate] = useState<string>(() => dueDate || formatLocalDate(now))
  const [customTime, setCustomTime] = useState<string>(() => getSuggestedCustomTime(now))

  const activeOffsets = hasDueDate ? normalizeReminderOffsets(reminderOffsets) : []
  const activeCustoms = normalizeCustomReminders(customReminders)
  const isNone = activeOffsets.length === 0 && activeCustoms.length === 0

  const summary = formatTodoReminderSummary(
    { dueDate: hasDueDate ? dueDate || formatLocalDate(now) : null, reminderOffsets, customReminders },
    now
  )

  const setOpenSafe = (next: boolean) => {
    setOpen(next)
    onOpenChange?.(next)
    if (!next) setAddingCustom(false)
  }

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return
    const rect = triggerRef.current.getBoundingClientRect()
    const popW = 240
    const estH = addingCustom ? 355 : 300
    const margin = 18

    let left = rect.left
    if (left + popW > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - popW - margin)
    }
    if (left < margin) left = margin

    let top = rect.bottom + 6
    if (top + estH > window.innerHeight - 16) {
      top = Math.max(14, rect.top - estH - 6)
    }

    setPos({ top: Math.round(top), left: Math.round(left) })
  }, [open, addingCustom, activeCustoms.length])

  useEffect(() => {
    if (!open) return

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null
      const targetEl = target instanceof HTMLElement ? target : target?.parentElement
      if (
        (target && triggerRef.current?.contains(target)) ||
        (target && popoverRef.current?.contains(target)) ||
        Boolean(targetEl?.closest?.('[data-time-popover="true"]'))
      ) {
        return
      }
      setOpenSafe(false)
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.querySelector('[data-time-popover="true"]')) {
          return
        }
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

  const handleSelectNone = () => {
    onChange([], [])
  }

  const handleToggleOffset = (minutes: number) => {
    if (!hasDueDate) return
    const exists = activeOffsets.includes(minutes)
    const next = exists
      ? activeOffsets.filter((m) => m !== minutes)
      : normalizeReminderOffsets([...activeOffsets, minutes])
    onChange(next, activeCustoms)
  }

  const handleAddCustom = () => {
    if (!customDate || !customTime) return
    const dtStr = `${customDate}T${customTime}`
    const nextCustoms = normalizeCustomReminders([...activeCustoms, dtStr])
    onChange(activeOffsets, nextCustoms)
    setAddingCustom(false)
  }

  const handleRemoveCustom = (dtStr: string) => {
    onChange(
      activeOffsets,
      activeCustoms.filter((c) => c !== dtStr)
    )
  }

  const tooltipText =
    title ||
    (summary.details.length > 0
      ? `提醒：${summary.details.join('、')}（点击修改）`
      : '设置提醒时间（支持多选与指定时间）')

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          if (!open) {
            setCustomDate(dueDate || formatLocalDate(now))
            setCustomTime(getSuggestedCustomTime(now))
          }
          setOpenSafe(!open)
        }}
        title={tooltipText}
        className={clsx(
          'inline-flex cursor-pointer items-center transition',
          variant === 'icon' &&
            'h-6 w-6 justify-center rounded-md text-ink/45 hover:bg-ink/10 hover:text-accent-text',
          variant === 'badge' &&
            clsx(
              'gap-1 rounded-md px-1.5 py-0.2 text-[10.5px] font-medium',
              summary.count > 0
                ? 'bg-accent/12 text-accent-text hover:bg-accent/22'
                : 'bg-ink/[0.06] text-ink/45 hover:bg-ink/12 hover:text-ink/80'
            ),
          variant === 'chip' &&
            clsx(
              'gap-1 rounded-md px-2 py-0.5 text-[11px]',
              summary.count > 0
                ? 'bg-accent/18 text-accent-text hover:bg-accent/26'
                : 'bg-ink/[0.05] text-ink/55 hover:bg-ink/10 hover:text-ink/85'
            )
        )}
      >
        {summary.count > 0 ? (
          <Bell className={variant === 'icon' ? 'h-3.5 w-3.5' : 'h-2.5 w-2.5'} />
        ) : variant === 'icon' || !hasDueDate ? (
          <Bell className={variant === 'icon' ? 'h-3.5 w-3.5' : 'h-2.5 w-2.5 opacity-70'} />
        ) : (
          <BellOff className="h-2.5 w-2.5 opacity-70" />
        )}
        {variant !== 'icon' && (
          <span>{summary.text ?? (hasDueDate ? '无提醒' : '提醒')}</span>
        )}
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            data-interactive-surface="true"
            data-perch-popover="true"
            data-reminder-popover="true"
            style={{ top: pos.top, left: pos.left }}
            onClick={(e) => e.stopPropagation()}
            className="perch-popover animate-perch-panel fixed z-50 w-[240px] overflow-hidden rounded-[14px] p-2 backdrop-blur-md"
          >
            {/* 头部 */}
            <div className="mb-1 flex items-center justify-between px-1.5 pb-1">
              <span className="text-[11.5px] font-medium text-ink/85">提醒时间（可多选）</span>
              <button
                type="button"
                onClick={() => setOpenSafe(false)}
                className="cursor-pointer rounded-md bg-accent/18 px-2 py-0.5 text-[10.5px] font-medium text-accent-text transition hover:bg-accent/28"
              >
                确定
              </button>
            </div>

            <div className="perch-scroll max-h-[272px] space-y-0.5 overflow-y-auto pr-0.5">
              {/* 无 */}
              <button
                type="button"
                onClick={handleSelectNone}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] text-ink/85 transition hover:bg-ink/[0.06]"
              >
                <span
                  className={clsx(
                    'flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border transition',
                    isNone
                      ? 'border-accent bg-accent text-accent-fg'
                      : 'border-ink/25 bg-transparent'
                  )}
                >
                  {isNone && <Check className="h-3 w-3 stroke-[2.8]" />}
                </span>
                <span>无</span>
              </button>

              <div className="my-1 border-t border-ink/[0.06]" />

              {!hasDueDate && (
                <div className="px-2 py-1 text-[10.5px] leading-snug text-ink/42">
                  先选截止日期可勾选相对提醒，或直接下方添加指定时间
                </div>
              )}

              {/* 钉钉全套 7 档相对预设 */}
              {REMINDER_OFFSET_PRESETS.map((preset) => {
                const checked = activeOffsets.includes(preset.minutes)
                return (
                  <button
                    key={preset.minutes}
                    type="button"
                    disabled={!hasDueDate}
                    onClick={() => handleToggleOffset(preset.minutes)}
                    className={clsx(
                      'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] transition',
                      hasDueDate
                        ? 'cursor-pointer text-ink/88 hover:bg-ink/[0.06]'
                        : 'cursor-not-allowed text-ink/32'
                    )}
                  >
                    <span
                      className={clsx(
                        'flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border transition',
                        checked
                          ? 'border-accent bg-accent text-accent-fg'
                          : hasDueDate
                            ? 'border-ink/25 bg-transparent'
                            : 'border-ink/12 bg-transparent'
                      )}
                    >
                      {checked && <Check className="h-3 w-3 stroke-[2.8]" />}
                    </span>
                    <span>{preset.label}</span>
                  </button>
                )
              })}

              {/* 已添加的指定绝对提醒时刻 */}
              {activeCustoms.length > 0 && (
                <>
                  <div className="my-1 border-t border-ink/[0.06]" />
                  {activeCustoms.map((dtStr) => (
                    <div
                      key={dtStr}
                      className="flex items-center justify-between gap-1.5 rounded-lg bg-accent/[0.08] px-2 py-1 text-[11.5px] text-accent-text"
                    >
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <Check className="h-3 w-3 shrink-0 stroke-[2.5]" />
                        指定：{formatCustomReminderShort(dtStr, now)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveCustom(dtStr)}
                        title="移除该指定提醒"
                        className="cursor-pointer rounded p-0.5 text-accent-text/70 hover:bg-ink/10 hover:text-ink"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </>
              )}
            </div>

            {/* + 添加指定时间 */}
            <div className="mt-1.5 border-t border-ink/[0.06] pt-1.5">
              {addingCustom ? (
                <div className="space-y-1.5 rounded-lg bg-ink/[0.04] p-2">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      value={customDate}
                      onChange={(e) => setCustomDate(e.target.value)}
                      className="min-w-0 flex-1 rounded-md border border-ink/12 bg-popover-inset px-1.5 py-1 text-[11px] text-ink outline-none focus:border-accent/60"
                    />
                    <TimePicker
                      value={customTime}
                      onChange={(nextTime) => {
                        if (nextTime) setCustomTime(nextTime)
                      }}
                      now={now}
                      allowClear={false}
                      variant="compact"
                      title="选择或输入指定提醒时刻"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAddingCustom(false)}
                      className="cursor-pointer rounded-md px-2 py-0.5 text-[11px] text-ink/55 hover:bg-ink/8 hover:text-ink"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      onClick={handleAddCustom}
                      className="cursor-pointer rounded-md bg-accent px-2.5 py-0.5 text-[11px] font-medium text-accent-fg hover:brightness-110"
                    >
                      添加提醒
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setAddingCustom(true)}
                  className="flex w-full cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11.5px] font-medium text-accent-text transition hover:bg-accent/12"
                >
                  <Plus className="h-3.5 w-3.5" />
                  添加指定时间
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  )
}
