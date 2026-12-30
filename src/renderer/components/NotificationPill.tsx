import React, { useEffect, useId, useRef, useState } from 'react'
import clsx from 'clsx'
import { Check, Clock, VolumeX, X } from 'lucide-react'
import { formatDueBadge } from '@shared/domain'
import type { ReminderAlertPayload } from '@shared/types'
import type { PomodoroController } from '../hooks/usePomodoro'

export const TODO_REMINDER_AUTO_HIDE_MS = 8000
const RESUME_MIN_REMAINING_MS = 2500

type PillVariant = 'todo' | 'work-done' | 'break-done'

interface NotificationPillProps {
  mode: 'island' | 'inline'
  now: Date
  activeReminder: ReminderAlertPayload | null
  pomodoro: PomodoroController
  onReminderComplete: (todoId: string) => void
  onReminderSnooze: (todoId: string, minutes: number) => void
  onReminderDismiss: (todoId: string, reminderKey: string) => void
  onReminderOpen: (todoId: string) => void
  onPomodoroOpen: () => void
}

/**
 * PixelPerch 风格无底框彩色渐变图标（28px 独立悬浮在胶囊左侧）
 */
const NotificationGlyph: React.FC<{
  variant: PillVariant
  ringing?: boolean
}> = ({ variant, ringing = false }) => {
  const uid = useId().replace(/:/g, '')

  if (variant === 'todo') {
    const gradId = `perch-todo-grad-${uid}`
    return (
      <svg
        viewBox="0 0 32 32"
        className="h-[28px] w-[28px] shrink-0 drop-shadow-[0_2px_6px_rgba(255,120,76,0.3)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="4" y1="3" x2="28" y2="29" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFD166" />
            <stop offset="52%" stopColor="#FF8E53" />
            <stop offset="100%" stopColor="#FF5B6B" />
          </linearGradient>
        </defs>
        <path
          d="M16 4.2a1.6 1.6 0 0 1 1.6 1.6v.52c4.18.74 7.15 4.35 7.15 8.78v4.35c0 1.24.53 2.42 1.46 3.24l.78.69a1.25 1.25 0 0 1-.83 2.18H5.84a1.25 1.25 0 0 1-.83-2.18l.78-.69a4.32 4.32 0 0 0 1.46-3.24V15.1c0-4.43 2.97-8.04 7.15-8.78V5.8A1.6 1.6 0 0 1 16 4.2Z"
          fill={`url(#${gradId})`}
        />
        <path
          d="M12.7 26.8h6.6a3.3 3.3 0 0 1-6.6 0Z"
          fill={`url(#${gradId})`}
          opacity="0.92"
        />
      </svg>
    )
  }

  if (variant === 'work-done') {
    const gradId = `perch-work-grad-${uid}`
    return (
      <svg
        viewBox="0 0 32 32"
        className={clsx(
          'h-[28px] w-[28px] shrink-0 drop-shadow-[0_2px_6px_rgba(37,208,230,0.32)]',
          ringing && 'animate-perch-bell'
        )}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="4" y1="4" x2="28" y2="28" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#35E5F2" />
            <stop offset="55%" stopColor="#4F9CFF" />
            <stop offset="100%" stopColor="#9B7BFF" />
          </linearGradient>
        </defs>
        <circle
          cx="16"
          cy="16.8"
          r="10.4"
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="2.8"
        />
        <path
          d="M13.2 4.1h5.6"
          stroke={`url(#${gradId})`}
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <path
          d="m11.8 16.9 2.9 2.9 5.7-6"
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  }

  // break-done（含冥想闹钟结束）
  const gradId = `perch-break-grad-${uid}`
  return (
    <svg
      viewBox="0 0 32 32"
      className={clsx(
        'h-[28px] w-[28px] shrink-0 drop-shadow-[0_2px_6px_rgba(52,211,153,0.32)]',
        ringing && 'animate-perch-bell'
      )}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="4" y1="4" x2="28" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#5EEAD4" />
          <stop offset="55%" stopColor="#34D399" />
          <stop offset="100%" stopColor="#25D0E6" />
        </linearGradient>
      </defs>
      <path
        d="M16 5.2c4.42 0 7.75 3.35 7.75 7.8v4.2c0 1.35.56 2.64 1.54 3.55l.52.48a1.15 1.15 0 0 1-.78 2H6.97a1.15 1.15 0 0 1-.78-2l.52-.48a4.83 4.83 0 0 0 1.54-3.55V13c0-4.45 3.33-7.8 7.75-7.8Z"
        fill={`url(#${gradId})`}
      />
      <path
        d="M13 24.7h6a3 3 0 0 1-6 0Z"
        fill={`url(#${gradId})`}
        opacity="0.9"
      />
      {ringing && (
        <>
          <path
            d="M5.4 10.6a10.6 10.6 0 0 0-1.3 5.2"
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="2"
            strokeLinecap="round"
            opacity="0.78"
          />
          <path
            d="M26.6 10.6a10.6 10.6 0 0 1 1.3 5.2"
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="2"
            strokeLinecap="round"
            opacity="0.78"
          />
        </>
      )}
    </svg>
  )
}

export const NotificationPill: React.FC<NotificationPillProps> = ({
  mode,
  now,
  activeReminder,
  pomodoro,
  onReminderComplete,
  onReminderSnooze,
  onReminderDismiss,
  onReminderOpen,
  onPomodoroOpen
}) => {
  const [hovered, setHovered] = useState(false)
  const autoHideTimerRef = useRef<number | null>(null)
  const remainingMsRef = useRef<number>(TODO_REMINDER_AUTO_HIDE_MS)
  const startedAtRef = useRef<number | null>(null)
  const activeReminderRef = useRef<ReminderAlertPayload | null>(activeReminder)
  activeReminderRef.current = activeReminder
  const onReminderDismissRef = useRef(onReminderDismiss)
  onReminderDismissRef.current = onReminderDismiss

  const isTodo = Boolean(activeReminder)
  const isPomodoroAlert = !isTodo && pomodoro.status === 'awaitingAction'
  const isWorkDone = isPomodoroAlert && pomodoro.awaitingKind === 'work-done'
  const variant: PillVariant = isTodo ? 'todo' : isWorkDone ? 'work-done' : 'break-done'

  const reminderIdentity = activeReminder
    ? `${activeReminder.todoId}:${activeReminder.reminderKey}`
    : null

  // 新通知切换时重置悬停与 8 秒倒计时
  useEffect(() => {
    setHovered(false)
    remainingMsRef.current = TODO_REMINDER_AUTO_HIDE_MS
    startedAtRef.current = null
  }, [reminderIdentity, isPomodoroAlert, pomodoro.awaitingKind])

  // 快速划出透明窗口边缘时兜底收回操作行
  useEffect(() => {
    if (!hovered) return
    const handleDocLeave = () => setHovered(false)
    document.addEventListener('mouseleave', handleDocLeave)
    return () => document.removeEventListener('mouseleave', handleDocLeave)
  }, [hovered])

  // 收起态待办提醒：8 秒后自动缩回普通胶囊，悬停期间暂停倒计时（仅依赖 reminderIdentity 防止秒级重渲染重置）
  useEffect(() => {
    if (autoHideTimerRef.current !== null) {
      window.clearTimeout(autoHideTimerRef.current)
      autoHideTimerRef.current = null
    }

    if (mode !== 'island' || !reminderIdentity) {
      startedAtRef.current = null
      return
    }

    if (hovered) {
      if (startedAtRef.current !== null) {
        const elapsed = Date.now() - startedAtRef.current
        remainingMsRef.current = Math.max(
          RESUME_MIN_REMAINING_MS,
          remainingMsRef.current - elapsed
        )
        startedAtRef.current = null
      }
      return
    }

    const waitMs = Math.max(RESUME_MIN_REMAINING_MS, remainingMsRef.current)
    startedAtRef.current = Date.now()
    autoHideTimerRef.current = window.setTimeout(() => {
      autoHideTimerRef.current = null
      startedAtRef.current = null
      const current = activeReminderRef.current
      if (current) {
        onReminderDismissRef.current(current.todoId, current.reminderKey)
      }
    }, waitMs)

    return () => {
      if (autoHideTimerRef.current !== null) {
        window.clearTimeout(autoHideTimerRef.current)
        autoHideTimerRef.current = null
      }
    }
  }, [mode, reminderIdentity, hovered])

  if (!isTodo && !isPomodoroAlert) return null

  let title = ''
  let subtitle = ''

  if (activeReminder) {
    const dueText = formatDueBadge(activeReminder.dueDate, activeReminder.dueTime, now)
    title = `待办提醒 · ${activeReminder.reminderLabel || '已到期'}`
    subtitle = dueText ? `${dueText} ${activeReminder.title}` : activeReminder.title
  } else if (isWorkDone) {
    title = pomodoro.isExtensionBlock ? '顺延专注完成' : '番茄专注完成 · +1 🍅'
    subtitle = pomodoro.isAlarmRinging
      ? `${pomodoro.boundTaskTitle} · 点击静音`
      : pomodoro.boundTaskTitle
  } else {
    title = pomodoro.phase === 'longBreak' ? '长休时间结束' : '短休时间结束'
    subtitle = pomodoro.isAlarmRinging
      ? '冥想闹钟响铃中 · 点击静音'
      : '准备好开始下一轮专注了吗？'
  }

  const handleBodyClick = () => {
    if (isPomodoroAlert && pomodoro.isAlarmRinging) {
      pomodoro.silenceAlarm()
      return
    }
    if (activeReminder) {
      onReminderOpen(activeReminder.todoId)
      return
    }
    onPomodoroOpen()
  }

  const actionsVisible = mode === 'inline' || hovered

  const renderActions = () => {
    if (activeReminder) {
      return (
        <>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onReminderComplete(activeReminder.todoId)
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-[11.5px] font-medium text-accent-fg transition hover:brightness-110"
          >
            <Check className="h-3 w-3 stroke-[2.4]" />
            完成
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onReminderSnooze(activeReminder.todoId, 15)
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-ink/8 px-2.5 py-1 text-[11.5px] text-ink/85 transition hover:bg-ink/15"
          >
            <Clock className="h-3 w-3 text-ink/60" />
            延后15分
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onReminderSnooze(activeReminder.todoId, 60)
            }}
            className="cursor-pointer rounded-full bg-ink/8 px-2.5 py-1 text-[11.5px] text-ink/85 transition hover:bg-ink/15"
          >
            延后1小时
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onReminderDismiss(activeReminder.todoId, activeReminder.reminderKey)
            }}
            className="ml-auto cursor-pointer rounded-full px-2 py-1 text-[11.5px] text-ink/55 transition hover:bg-ink/10 hover:text-ink"
          >
            知道了
          </button>
        </>
      )
    }

    if (isWorkDone) {
      return (
        <>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              pomodoro.startBreak(pomodoro.recommendLongBreak ? 'longBreak' : 'shortBreak')
            }}
            className="cursor-pointer rounded-full bg-accent px-2.5 py-1 text-[11.5px] font-medium text-accent-fg transition hover:brightness-110"
          >
            {pomodoro.recommendLongBreak ? '开始长休' : '开始短休'}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              pomodoro.extendWorkMinutes(5)
            }}
            className="cursor-pointer rounded-full bg-ink/8 px-2.5 py-1 text-[11.5px] text-ink/85 transition hover:bg-ink/15"
          >
            顺延5分钟
          </button>
          {pomodoro.boundTaskId && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                void pomodoro.completeBoundTaskFromAlert()
              }}
              className="cursor-pointer rounded-full bg-success/18 px-2.5 py-1 text-[11.5px] text-success transition hover:bg-success/28"
            >
              完成任务
            </button>
          )}
          {pomodoro.isAlarmRinging && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                pomodoro.silenceAlarm()
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-warn/18 px-2 py-1 text-[11px] font-medium text-warn transition hover:bg-warn/28"
              title="停止循环响铃"
            >
              <VolumeX className="h-3 w-3" />
              静音
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              pomodoro.dismissToIdle()
            }}
            className="ml-auto flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-ink/45 transition hover:bg-ink/10 hover:text-ink"
            title="返回空闲"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </>
      )
    }

    return (
      <>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            void pomodoro.startWork()
          }}
          className="cursor-pointer rounded-full bg-accent px-3 py-1 text-[11.5px] font-medium text-accent-fg transition hover:brightness-110"
        >
          开启下一轮专注
        </button>
        {pomodoro.isAlarmRinging && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              pomodoro.silenceAlarm()
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-warn/18 px-2.5 py-1 text-[11.5px] font-medium text-warn transition hover:bg-warn/28"
            title="停止循环响铃"
          >
            <VolumeX className="h-3 w-3" />
            停止响铃
          </button>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            pomodoro.dismissToIdle()
          }}
          className="ml-auto cursor-pointer rounded-full bg-ink/8 px-2.5 py-1 text-[11.5px] text-ink/75 transition hover:bg-ink/15 hover:text-ink"
        >
          稍后再说
        </button>
      </>
    )
  }

  if (mode === 'inline') {
    return (
      <div
        onClick={handleBodyClick}
        className="perch-card animate-perch-panel mx-3.5 mb-2 cursor-pointer overflow-hidden rounded-[20px] transition-colors hover:border-ink/15"
      >
        <div className="flex items-center gap-3 px-3.5 py-2.5">
          <NotificationGlyph
            variant={variant}
            ringing={isPomodoroAlert && pomodoro.isAlarmRinging}
          />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] leading-snug font-semibold text-ink">
              {title}
            </div>
            <div className="mt-0.5 truncate text-[11.5px] leading-snug text-ink/58">
              {subtitle}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 border-t border-ink/[0.06] px-3.5 py-2">
          {renderActions()}
        </div>
      </div>
    )
  }

  // 收起态：PixelPerch 灵动岛大胶囊（默认 56px 纯胶囊，悬停丝滑向下扩出操作行）
  return (
    <div
      data-interactive-surface="true"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={handleBodyClick}
      className="perch-capsule animate-perch-island mt-2 w-auto min-w-[324px] max-w-[404px] cursor-pointer overflow-hidden rounded-[28px]"
    >
      <div className="flex h-[56px] items-center gap-3.5 pr-5 pl-[18px]">
        <NotificationGlyph
          variant={variant}
          ringing={isPomodoroAlert && pomodoro.isAlarmRinging}
        />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13.5px] leading-[1.3] font-semibold tracking-[-0.01em] text-ink">
            {title}
          </div>
          <div className="mt-[2px] truncate text-[12px] leading-[1.3] text-ink/58">
            {subtitle}
          </div>
        </div>
      </div>

      <div
        className={clsx(
          'grid transition-[grid-template-rows,opacity] duration-220 ease-[cubic-bezier(0.22,1,0.36,1)]',
          actionsVisible ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        )}
      >
        <div className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-1.5 border-t border-ink/[0.07] px-4 pt-2 pb-2.5">
            {renderActions()}
          </div>
        </div>
      </div>
    </div>
  )
}
