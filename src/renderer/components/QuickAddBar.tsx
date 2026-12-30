import React, { useEffect, useRef, useState } from 'react'
import clsx from 'clsx'
import { Calendar, Hash, Plus, Sun, X } from 'lucide-react'
import {
  addDaysToLocalDate,
  extractInlineTags,
  formatLocalDate,
  resolveDateForSelectedTime
} from '@shared/domain'
import type { CreateTodoInput, Priority } from '@shared/types'
import { ReminderPicker } from './ReminderPicker'
import { TimePicker } from './TimePicker'

interface QuickAddBarProps {
  defaultMyDay: boolean
  defaultReminderOffsets: number[]
  existingTags: string[]
  now: Date
  inputRef?: React.RefObject<HTMLInputElement | null>
  onCreate: (input: CreateTodoInput) => Promise<void>
  onDraftStateChange?: (hasDraft: boolean) => void
}

const PRIORITY_OPTIONS: Array<{ value: Priority; label: string; dotClass: string }> = [
  { value: 'normal', label: '普通', dotClass: 'bg-ink/40' },
  { value: 'medium', label: '中', dotClass: 'bg-[#F59E0B]' },
  { value: 'high', label: '高', dotClass: 'bg-[#F43F5E]' }
]

export const QuickAddBar: React.FC<QuickAddBarProps> = ({
  defaultMyDay,
  defaultReminderOffsets,
  existingTags,
  now,
  inputRef,
  onCreate,
  onDraftStateChange
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [rawTitle, setRawTitle] = useState('')
  const [expanded, setExpanded] = useState(false)
  const [dueDate, setDueDate] = useState<string>('')
  const [dueTime, setDueTime] = useState<string>('')
  const [reminderOffsets, setReminderOffsets] = useState<number[]>([])
  const [customReminders, setCustomReminders] = useState<string[]>([])
  const [reminderTouched, setReminderTouched] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [timePickerOpen, setTimePickerOpen] = useState(false)
  const [priority, setPriority] = useState<Priority>('normal')
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [tagDraft, setTagDraft] = useState('')
  const [showTagPicker, setShowTagPicker] = useState(false)
  const [isMyDay, setIsMyDay] = useState(defaultMyDay)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    setIsMyDay(defaultMyDay)
  }, [defaultMyDay])

  const hasDraft = Boolean(
    rawTitle.trim() ||
      dueDate ||
      dueTime ||
      customReminders.length > 0 ||
      selectedTags.length > 0 ||
      tagDraft.trim() ||
      priority !== 'normal'
  )

  useEffect(() => {
    onDraftStateChange?.(hasDraft)
  }, [hasDraft, onDraftStateChange])

  useEffect(() => {
    return () => {
      onDraftStateChange?.(false)
    }
  }, [onDraftStateChange])

  // 未手动修改单条提醒时，截止日期或全局默认提醒变化均自动同步预选值
  useEffect(() => {
    if (reminderTouched) return
    if (dueDate) {
      setReminderOffsets([...defaultReminderOffsets])
    } else {
      setReminderOffsets([])
    }
  }, [dueDate, defaultReminderOffsets, reminderTouched])

  const todayStr = formatLocalDate(now)
  const tomorrowStr = addDaysToLocalDate(todayStr, 1)

  const applyDueDateChange = (nextDate: string) => {
    const hadDate = Boolean(dueDate)
    const hasDate = Boolean(nextDate)
    setDueDate(nextDate)
    if (!hasDate) {
      setDueTime('')
      if (!reminderTouched) {
        setReminderOffsets([])
      }
    } else if (!hadDate && !reminderTouched) {
      setReminderOffsets([...defaultReminderOffsets])
    }
  }

  const handleDueTimeChange = (nextTime: string) => {
    setDueTime(nextTime)
    if (nextTime && !dueDate) {
      const resolved = resolveDateForSelectedTime(dueDate, nextTime, now)
      if (resolved.dueDate) {
        applyDueDateChange(resolved.dueDate)
      }
    }
  }

  const handleToggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    )
  }

  const handleAddDraftTag = () => {
    const clean = tagDraft.replace(/^#+/, '').trim()
    if (!clean) return
    if (!selectedTags.includes(clean)) {
      setSelectedTags((prev) => [...prev, clean])
    }
    setTagDraft('')
  }

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (submitting) return
    const parsed = extractInlineTags(rawTitle)
    if (!parsed.title) return

    const mergedTags = Array.from(new Set([...selectedTags, ...parsed.tags]))
    const effectiveDueDate =
      dueDate || (dueTime ? resolveDateForSelectedTime('', dueTime, now).dueDate || todayStr : null)
    const effectiveOffsets = effectiveDueDate
      ? reminderTouched
        ? reminderOffsets
        : reminderOffsets.length > 0
          ? reminderOffsets
          : [...defaultReminderOffsets]
      : []

    setSubmitting(true)
    try {
      await onCreate({
        title: parsed.title,
        priority,
        tags: mergedTags,
        isMyDay,
        dueDate: effectiveDueDate,
        dueTime: effectiveDueDate && dueTime ? dueTime : null,
        reminderOffsets: effectiveOffsets,
        customReminders
      })
      setRawTitle('')
      setDueDate('')
      setDueTime('')
      setReminderOffsets([])
      setCustomReminders([])
      setReminderTouched(false)
      setPriority('normal')
      setSelectedTags([])
      setShowTagPicker(false)
      setIsMyDay(defaultMyDay)
    } finally {
      setSubmitting(false)
    }
  }

  const handleBlurContainer = (e: React.FocusEvent<HTMLDivElement>) => {
    const nextTarget = e.relatedTarget as HTMLElement | null
    if (
      pickerOpen ||
      timePickerOpen ||
      (nextTarget && containerRef.current?.contains(nextTarget)) ||
      Boolean(nextTarget?.closest?.('[data-perch-popover="true"], [data-reminder-popover="true"]'))
    ) {
      return
    }
    if (!hasDraft) {
      setExpanded(false)
      setShowTagPicker(false)
    }
  }

  return (
    <div
      ref={containerRef}
      onFocus={() => {
        setExpanded(true)
      }}
      onBlur={handleBlurContainer}
      className={clsx(
        'perch-input-shell mx-3.5 mt-1 mb-2.5 overflow-hidden transition-all duration-200',
        expanded ? 'rounded-[18px]' : 'rounded-full'
      )}
    >
      <form onSubmit={(e) => void handleSubmit(e)}>
        {/* 单行胶囊输入框 */}
        <div className="flex h-[39px] items-center gap-2.5 px-3.5">
          <Plus className="h-4 w-4 shrink-0 stroke-[2] text-accent-text" />
          <input
            ref={inputRef}
            type="text"
            value={rawTitle}
            onChange={(e) => setRawTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation()
                ;(e.target as HTMLInputElement).blur()
                setExpanded(false)
                setShowTagPicker(false)
              }
            }}
            placeholder="添加待办，例如：周五交房租 #生活"
            className="w-full bg-transparent text-[13px] text-ink placeholder-ink/38 outline-none"
          />
          {rawTitle.trim() && (
            <button
              type="submit"
              disabled={submitting}
              className="shrink-0 cursor-pointer rounded-full bg-accent px-2.5 py-0.5 text-[11.5px] font-medium text-accent-fg transition hover:brightness-110 disabled:opacity-50"
            >
              添加
            </button>
          )}
        </div>

        {/* 聚焦展开的极简元数据工具条 */}
        {expanded && (
          <div className="perch-subpanel border-t border-ink/[0.06] px-3 py-2">
            {/* 第一行：快捷日期 + 可选时刻 */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyDueDateChange(dueDate === todayStr ? '' : todayStr)}
                className={clsx(
                  'cursor-pointer rounded-md px-2 py-0.5 text-[11px] transition',
                  dueDate === todayStr
                    ? 'bg-accent/20 text-accent-text'
                    : 'bg-ink/[0.05] text-ink/60 hover:bg-ink/10 hover:text-ink/90'
                )}
              >
                今天
              </button>
              <button
                type="button"
                onClick={() => applyDueDateChange(dueDate === tomorrowStr ? '' : tomorrowStr)}
                className={clsx(
                  'cursor-pointer rounded-md px-2 py-0.5 text-[11px] transition',
                  dueDate === tomorrowStr
                    ? 'bg-accent/20 text-accent-text'
                    : 'bg-ink/[0.05] text-ink/60 hover:bg-ink/10 hover:text-ink/90'
                )}
              >
                明天
              </button>

              <label className="inline-flex items-center gap-1 rounded-md bg-ink/[0.05] px-1.5 py-0.5 text-[11px] text-ink/65 hover:bg-ink/10">
                <Calendar className="h-3 w-3 text-ink/45" />
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => applyDueDateChange(e.target.value)}
                  className="w-[96px] bg-transparent text-[11px] text-ink/85 outline-none"
                />
              </label>

              <TimePicker
                value={dueTime}
                now={now}
                allowClear
                showTomorrowRolloverHint={!dueDate}
                variant="chip"
                onOpenChange={setTimePickerOpen}
                onChange={handleDueTimeChange}
              />

              {(dueDate || dueTime) && (
                <button
                  type="button"
                  onClick={() => {
                    applyDueDateChange('')
                    setDueTime('')
                  }}
                  title="清除截止时间"
                  className="cursor-pointer rounded p-0.5 text-ink/40 hover:bg-ink/10 hover:text-ink/80"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            {/* 第二行：提醒多选器 + 优先级色点 + 标签 + 加入今日 */}
            <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <ReminderPicker
                  hasDueDate={Boolean(dueDate)}
                  dueDate={dueDate || null}
                  reminderOffsets={reminderOffsets}
                  customReminders={customReminders}
                  now={now}
                  variant="chip"
                  onOpenChange={setPickerOpen}
                  onChange={(nextOffsets, nextCustoms) => {
                    setReminderTouched(true)
                    setReminderOffsets(nextOffsets)
                    setCustomReminders(nextCustoms)
                  }}
                />

                <div className="inline-flex items-center rounded-lg bg-ink/[0.04] p-0.5">
                  {PRIORITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setPriority(opt.value)}
                      className={clsx(
                        'inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] transition',
                        priority === opt.value
                          ? 'bg-ink/12 text-ink'
                          : 'text-ink/50 hover:text-ink/80'
                      )}
                    >
                      <span className={clsx('h-2 w-2 rounded-full', opt.dotClass)} />
                      {opt.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setShowTagPicker((prev) => !prev)}
                  className={clsx(
                    'inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-[11px] transition',
                    showTagPicker || selectedTags.length > 0
                      ? 'bg-accent/18 text-accent-text'
                      : 'bg-ink/[0.05] text-ink/55 hover:bg-ink/10 hover:text-ink/85'
                  )}
                >
                  <Hash className="h-3 w-3" />
                  {selectedTags.length > 0 ? `${selectedTags.length} 标签` : '标签'}
                </button>
              </div>

              <button
                type="button"
                onClick={() => setIsMyDay((prev) => !prev)}
                className={clsx(
                  'inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-[11px] transition',
                  isMyDay
                    ? 'bg-accent/18 text-accent-text'
                    : 'bg-ink/[0.05] text-ink/50 hover:bg-ink/10 hover:text-ink/80'
                )}
              >
                <Sun className="h-3 w-3" />
                今日聚焦
              </button>
            </div>

            {/* 已选标签与标签选择器 */}
            {(showTagPicker || selectedTags.length > 0) && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-ink/[0.05] pt-2">
                {selectedTags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 rounded-full bg-accent/18 px-2 py-0.5 text-[11px] text-accent-text"
                  >
                    #{tag}
                    <button
                      type="button"
                      onClick={() => handleToggleTag(tag)}
                      className="cursor-pointer hover:text-ink"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </span>
                ))}

                {existingTags
                  .filter((tag) => !selectedTags.includes(tag))
                  .slice(0, 8)
                  .map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => handleToggleTag(tag)}
                      className="cursor-pointer rounded-full bg-ink/[0.06] px-2 py-0.5 text-[11px] text-ink/60 transition hover:bg-ink/12 hover:text-ink"
                    >
                      +#{tag}
                    </button>
                  ))}

                {showTagPicker && (
                  <div className="inline-flex items-center gap-1 rounded-full bg-ink/[0.06] px-2 py-0.5">
                    <input
                      type="text"
                      value={tagDraft}
                      onChange={(e) => setTagDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          handleAddDraftTag()
                        }
                      }}
                      placeholder="新标签..."
                      className="w-16 bg-transparent text-[11px] text-ink placeholder-ink/35 outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddDraftTag}
                      className="cursor-pointer text-[11px] text-accent-text hover:brightness-125"
                    >
                      +
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </form>
    </div>
  )
}
