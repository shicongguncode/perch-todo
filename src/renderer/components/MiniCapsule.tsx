import React, { useRef } from 'react'
import clsx from 'clsx'
import { Bell, Check, Clock, GripVertical, Pause, Play, Sparkles, Timer, X } from 'lucide-react'
import { formatDueBadge, getCapsuleIdleSummary } from '@shared/domain'
import type { ReminderAlertPayload, TodoItem } from '@shared/types'
import { formatTimerClock, type PomodoroController } from '../hooks/usePomodoro'

interface MiniCapsuleProps {
  todos: TodoItem[]
  now: Date
  pomodoro: PomodoroController
  activeReminder: ReminderAlertPayload | null
  onExpandRequest: () => void
  onHoverEnter: () => void
  onHoverLeave: () => void
  onDragStateChange: (dragging: boolean) => void
  onReminderComplete: (todoId: string) => void
  onReminderSnooze: (todoId: string, minutes: number) => void
  onReminderDismiss: (todoId: string, reminderKey: string) => void
}

export const MiniCapsule: React.FC<MiniCapsuleProps> = ({
  todos,
  now,
  pomodoro,
  activeReminder,
  onExpandRequest,
  onHoverEnter,
  onHoverLeave,
  onDragStateChange,
  onReminderComplete,
  onReminderSnooze,
  onReminderDismiss
}) => {
  const dragMovedRef = useRef(false)
  const startClientXRef = useRef(0)

  const handleCapsulePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    // 忽略按钮点击
    if ((e.target as HTMLElement).closest('button')) return

    const target = e.currentTarget
    const isExplicitHandle = Boolean((e.target as HTMLElement).closest('[data-drag-handle="true"]'))
    startClientXRef.current = e.screenX
    dragMovedRef.current = isExplicitHandle

    let dragStarted = false
    const beginNativeDrag = () => {
      if (dragStarted) return
      dragStarted = true
      onDragStateChange(true)
      window.perchApi.startWindowDrag('top-edge')
    }

    if (isExplicitHandle) {
      beginNativeDrag()
    }

    try {
      target.setPointerCapture(e.pointerId)
    } catch {
      // ignore
    }

    const onMove = (ev: PointerEvent) => {
      if (!dragStarted && Math.abs(ev.screenX - startClientXRef.current) > 4) {
        dragMovedRef.current = true
        beginNativeDrag()
      }
      if (dragStarted) {
        window.perchApi.updateWindowDrag()
      }
    }

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      try {
        target.releasePointerCapture(ev.pointerId)
      } catch {
        // ignore
      }
      if (dragStarted) {
        window.perchApi.endWindowDrag()
        onDragStateChange(false)
      }
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  // 1. 到期提醒呼吸高亮卡片（不抢焦点）
  if (activeReminder) {
    const dueText = formatDueBadge(activeReminder.dueDate, activeReminder.dueTime, now)
    return (
      <div
        data-interactive-surface="true"
        className="perch-surface animate-perch-alert animate-perch-panel mt-2 w-[404px] rounded-[18px] px-3.5 py-2.5"
      >
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-warn">
            <Bell className="h-3.5 w-3.5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium tracking-wide text-accent-text">
                待办提醒 · {activeReminder.reminderLabel || '已到期'}
              </span>
              {dueText && <span className="text-[11px] text-ink/48">截止 {dueText}</span>}
            </div>
            <p className="mt-0.5 truncate text-[13.5px] font-medium text-ink">
              {activeReminder.title}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onReminderComplete(activeReminder.todoId)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-[11.5px] font-medium text-accent-fg transition hover:brightness-110"
              >
                <Check className="h-3 w-3 stroke-[2.4]" />
                完成
              </button>
              <button
                type="button"
                onClick={() => onReminderSnooze(activeReminder.todoId, 15)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-ink/8 px-2 py-1 text-[11.5px] text-ink/85 transition hover:bg-ink/14"
              >
                <Clock className="h-3 w-3 text-ink/60" />
                延后15分
              </button>
              <button
                type="button"
                onClick={() => onReminderSnooze(activeReminder.todoId, 60)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-ink/8 px-2 py-1 text-[11.5px] text-ink/85 transition hover:bg-ink/14"
              >
                延后1小时
              </button>
              <button
                type="button"
                onClick={() =>
                  onReminderDismiss(activeReminder.todoId, activeReminder.reminderKey)
                }
                className="ml-auto inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] text-ink/55 transition hover:bg-ink/8 hover:text-ink"
              >
                知道了
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // 2. 番茄钟到点手动流转确认卡（不抢焦点）
  if (pomodoro.status === 'awaitingAction') {
    const isWorkDone = pomodoro.awaitingKind === 'work-done'
    return (
      <div
        data-interactive-surface="true"
        className="perch-surface animate-perch-alert animate-perch-panel mt-2 w-[404px] rounded-[18px] px-3.5 py-2.5"
      >
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent/18 text-accent-text">
            <Sparkles className="h-3.5 w-3.5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between">
              <span className="text-[11.5px] font-medium text-accent-text">
                {isWorkDone
                  ? pomodoro.isExtensionBlock
                    ? '顺延专注完成'
                    : '番茄专注完成 · +1 🍅'
                  : '休息时间结束'}
              </span>
              <button
                type="button"
                onClick={pomodoro.dismissToIdle}
                className="cursor-pointer rounded-md p-0.5 text-ink/40 transition hover:bg-ink/10 hover:text-ink"
                title="返回空闲"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="mt-0.5 truncate text-[13px] font-medium text-ink">
              {isWorkDone ? pomodoro.boundTaskTitle : '准备好开始下一轮专注了吗？'}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {isWorkDone ? (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      pomodoro.startBreak(pomodoro.recommendLongBreak ? 'longBreak' : 'shortBreak')
                    }
                    className="cursor-pointer rounded-lg bg-accent px-2.5 py-1 text-[11.5px] font-medium text-accent-fg transition hover:brightness-110"
                  >
                    {pomodoro.recommendLongBreak ? '开始长休' : '开始短休'}
                  </button>
                  <button
                    type="button"
                    onClick={() => pomodoro.extendWorkMinutes(5)}
                    className="cursor-pointer rounded-lg bg-ink/8 px-2.5 py-1 text-[11.5px] text-ink/85 transition hover:bg-ink/14"
                  >
                    顺延5分钟
                  </button>
                  {pomodoro.boundTaskId && (
                    <button
                      type="button"
                      onClick={() => void pomodoro.completeBoundTaskFromAlert()}
                      className="cursor-pointer rounded-lg bg-success/18 px-2.5 py-1 text-[11.5px] text-success transition hover:bg-success/28"
                    >
                      完成任务
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void pomodoro.startWork()}
                    className="cursor-pointer rounded-lg bg-accent px-2.5 py-1 text-[11.5px] font-medium text-accent-fg transition hover:brightness-110"
                  >
                    开启下一轮专注
                  </button>
                  <button
                    type="button"
                    onClick={pomodoro.dismissToIdle}
                    className="cursor-pointer rounded-lg bg-ink/8 px-2.5 py-1 text-[11.5px] text-ink/75 transition hover:bg-ink/14"
                  >
                    稍后再说
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    )
  }

  // 3. 番茄专注/休息运行态胶囊
  const isPomodoroActive = pomodoro.status === 'running' || pomodoro.status === 'paused'
  if (isPomodoroActive) {
    const isBreak = pomodoro.phase !== 'work'
    return (
      <div
        data-interactive-surface="true"
        onMouseEnter={onHoverEnter}
        onMouseLeave={onHoverLeave}
        onPointerDown={handleCapsulePointerDown}
        onClick={() => {
          if (!dragMovedRef.current) onExpandRequest()
        }}
        className="perch-capsule group relative mt-2 flex h-[30px] max-w-[348px] cursor-pointer items-center gap-2 overflow-hidden rounded-full pr-1.5 pl-2 transition-all duration-200 hover:border-accent/45"
      >
        <span
          data-drag-handle="true"
          title="按住沿屏幕顶边左右拖动"
          className="flex cursor-grab items-center text-ink/28 transition hover:text-ink/65 active:cursor-grabbing"
        >
          <GripVertical className="h-3.5 w-3.5" />
        </span>

        <span
          className={clsx(
            'flex h-4 w-4 shrink-0 items-center justify-center rounded-full',
            isBreak ? 'bg-success/20 text-success' : 'bg-accent/20 text-accent-text'
          )}
        >
          <Timer className="h-2.5 w-2.5 stroke-[2.2]" />
        </span>

        <span
          className={clsx(
            'font-mono text-[12px] leading-none font-bold tracking-tight tabular-nums',
            pomodoro.status === 'paused'
              ? 'text-warn'
              : isBreak
                ? 'text-success'
                : 'text-accent-text'
          )}
        >
          {formatTimerClock(pomodoro.remainingSeconds)}
        </span>

        <span className="max-w-[164px] truncate text-[12px] leading-none font-medium text-ink/90">
          {isBreak
            ? pomodoro.phase === 'longBreak'
              ? '长休中'
              : '短休中'
            : pomodoro.boundTaskTitle}
        </span>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            pomodoro.togglePause()
          }}
          title={pomodoro.status === 'running' ? '暂停' : '继续'}
          className="ml-0.5 flex h-[18px] w-[18px] shrink-0 cursor-pointer items-center justify-center rounded-full bg-ink/8 text-ink/80 transition hover:bg-ink/16 hover:text-ink"
        >
          {pomodoro.status === 'running' ? (
            <Pause className="h-2.5 w-2.5 stroke-[2.3]" />
          ) : (
            <Play className="h-2.5 w-2.5 translate-x-[0.5px] stroke-[2.3]" />
          )}
        </button>

        {/* 底部 2px 主题强调色实时进度条 */}
        <div className="pointer-events-none absolute right-0 bottom-0 left-0 h-[2px] bg-ink/8">
          <div
            className={clsx(
              'h-full transition-all duration-300',
              isBreak ? 'bg-success' : 'bg-accent'
            )}
            style={{ width: `${Math.round(pomodoro.progress * 100)}%` }}
          />
        </div>
      </div>
    )
  }

  // 4. 空闲态顶部迷你胶囊
  const summary = getCapsuleIdleSummary(todos, now)
  const urgentLabel = summary.urgentTodo
    ? summary.urgentTodo.dueTime
      ? `${summary.urgentTodo.dueTime} ${summary.urgentTodo.title}`
      : summary.urgentTodo.title
    : null

  return (
    <div
      data-interactive-surface="true"
      onMouseEnter={onHoverEnter}
      onMouseLeave={onHoverLeave}
      onPointerDown={handleCapsulePointerDown}
      onClick={() => {
        if (!dragMovedRef.current) onExpandRequest()
      }}
      className="perch-capsule group mt-2 flex h-[30px] max-w-[320px] min-w-[168px] cursor-pointer items-center gap-2 rounded-full pr-3 pl-2 transition-all duration-200 hover:border-ink/22"
    >
      <span
        data-drag-handle="true"
        title="按住沿屏幕顶边左右拖动避让标签栏"
        className="flex cursor-grab items-center text-ink/28 transition hover:text-ink/65 active:cursor-grabbing"
      >
        <GripVertical className="h-3.5 w-3.5" />
      </span>

      <span
        style={
          !summary.urgentIsOverdue && summary.todayActiveCount > 0
            ? { boxShadow: '0 0 6px var(--perch-accent)' }
            : undefined
        }
        className={clsx(
          'h-1.5 w-1.5 shrink-0 rounded-full',
          summary.urgentIsOverdue
            ? 'bg-[#F43F5E] shadow-[0_0_6px_rgba(244,63,94,0.8)]'
            : summary.todayActiveCount > 0
              ? 'bg-accent'
              : 'bg-ink/35'
        )}
      />

      <span className="truncate text-[12px] leading-none font-medium text-ink/90">
        {urgentLabel
          ? summary.urgentIsOverdue
            ? `逾期 · ${urgentLabel}`
            : urgentLabel
          : summary.todayActiveCount > 0
            ? `今日待办 ${summary.todayActiveCount}`
            : 'PerchTodo · 无待办'}
      </span>

      {urgentLabel && summary.todayActiveCount > 1 && (
        <span className="ml-auto shrink-0 rounded-full bg-ink/10 px-1.5 py-[2px] text-[10.5px] leading-none font-medium text-ink/65">
          {summary.todayActiveCount}
        </span>
      )}
    </div>
  )
}
