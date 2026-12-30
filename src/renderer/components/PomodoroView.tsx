import React, { useMemo } from 'react'
import clsx from 'clsx'
import {
  BellRing,
  CheckCircle2,
  Coffee,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  VolumeX
} from 'lucide-react'
import { computeFocusStats, formatDurationShort } from '@shared/domain'
import type { AppSettings, FocusSessionRecord, TodoItem } from '@shared/types'
import { formatTimerClock, type PomodoroController } from '../hooks/usePomodoro'

interface PomodoroViewProps {
  pomodoro: PomodoroController
  todos: TodoItem[]
  sessions: FocusSessionRecord[]
  settings: AppSettings
  now: Date
}

export const PomodoroView: React.FC<PomodoroViewProps> = ({
  pomodoro,
  todos,
  sessions,
  settings,
  now
}) => {
  const activeTodos = useMemo(
    () => todos.filter((t) => !t.completed && !t.archived),
    [todos]
  )

  const stats = useMemo(() => computeFocusStats(sessions, now), [sessions, now])
  const maxDayMinutes = useMemo(
    () => Math.max(25, ...stats.last7Days.map((d) => d.totalMinutes)),
    [stats.last7Days]
  )

  const isBreak = pomodoro.phase !== 'work'
  const ringRadius = 64
  const ringCircumference = 2 * Math.PI * ringRadius
  const dashOffset = ringCircumference * (1 - pomodoro.progress)

  const phaseLabel =
    pomodoro.phase === 'work'
      ? pomodoro.isExtensionBlock
        ? '顺延专注中'
        : '番茄专注'
      : pomodoro.phase === 'longBreak'
        ? '长休息'
        : '短休息'

  return (
    <div className="perch-scroll flex-1 overflow-y-auto px-3.5 pb-3.5">
      {/* 绑定待办选择器 */}
      <div className="perch-card flex items-center justify-between gap-2 rounded-xl px-3 py-2">
        <span className="shrink-0 text-[11.5px] text-ink/50">专注目标</span>
        <select
          value={pomodoro.boundTaskId ?? ''}
          onChange={(e) => pomodoro.bindTask(e.target.value || null)}
          disabled={pomodoro.status === 'running' || pomodoro.status === 'paused'}
          className="min-w-0 flex-1 truncate rounded-md bg-transparent text-right text-[12.5px] font-medium text-ink outline-none disabled:opacity-65"
        >
          <option value="" style={{ backgroundColor: 'var(--perch-select-option-bg)' }} className="text-ink">
            自由专注（不绑定任务）
          </option>
          {activeTodos.map((todo) => (
            <option
              key={todo.id}
              value={todo.id}
              style={{ backgroundColor: 'var(--perch-select-option-bg)' }}
              className="text-ink"
            >
              {todo.title}
            </option>
          ))}
        </select>
      </div>

      {/* 核心环形倒计时器 */}
      <div className="mt-3 flex flex-col items-center">
        <div className="relative flex h-[156px] w-[156px] items-center justify-center">
          <svg className="h-full w-full -rotate-90" viewBox="0 0 156 156">
            <circle
              cx="78"
              cy="78"
              r={ringRadius}
              fill="none"
              stroke="var(--perch-ring-track)"
              strokeWidth="6"
            />
            <circle
              cx="78"
              cy="78"
              r={ringRadius}
              fill="none"
              stroke={isBreak ? 'var(--perch-success)' : 'var(--perch-accent)'}
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={ringCircumference}
              strokeDashoffset={dashOffset}
              style={{
                transition: 'stroke-dashoffset 320ms ease',
                filter: isBreak
                  ? 'drop-shadow(0 0 6px color-mix(in srgb, var(--perch-success) 45%, transparent))'
                  : 'drop-shadow(0 0 6px color-mix(in srgb, var(--perch-accent) 45%, transparent))'
              }}
            />
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span
              className={clsx(
                'text-[11px] font-medium tracking-wide',
                isBreak ? 'text-success' : 'text-accent-text'
              )}
            >
              {phaseLabel}
            </span>
            <span className="mt-0.5 font-mono text-[32px] leading-none font-semibold tracking-tight text-ink tabular-nums">
              {formatTimerClock(pomodoro.remainingSeconds)}
            </span>
            <span className="mt-1.5 max-w-[104px] truncate text-[11px] text-ink/48">
              {pomodoro.boundTaskTitle}
            </span>
          </div>
        </div>

        {/* 到点手动流转确认卡 vs 常规控制按钮组 */}
        {pomodoro.status === 'awaitingAction' ? (
          <div className="perch-card mt-3 w-full rounded-xl border-accent/35 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[12px] font-medium text-accent-text">
                {pomodoro.isAlarmRinging ? (
                  <BellRing className="h-3.5 w-3.5 animate-pulse" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>
                  {pomodoro.awaitingKind === 'work-done'
                    ? pomodoro.isExtensionBlock
                      ? '顺延专注已结束，选择下一步'
                      : '本轮番茄已完成（+1 🍅），选择下一步'
                    : '休息已结束，准备好开始专注了吗？'}
                </span>
              </div>
              {pomodoro.isAlarmRinging && (
                <button
                  type="button"
                  onClick={pomodoro.silenceAlarm}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md bg-warn/18 px-2 py-0.5 text-[11px] font-medium text-warn transition hover:bg-warn/28"
                  title="停止循环响铃"
                >
                  <VolumeX className="h-3 w-3" />
                  停止响铃
                </button>
              )}
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {pomodoro.awaitingKind === 'work-done' ? (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      pomodoro.startBreak(pomodoro.recommendLongBreak ? 'longBreak' : 'shortBreak')
                    }
                    className="cursor-pointer rounded-lg bg-accent px-3 py-1.5 text-[12px] font-medium text-accent-fg transition hover:brightness-110"
                  >
                    {pomodoro.recommendLongBreak
                      ? `开始长休 (${settings.pomodoroLongBreakMinutes}m)`
                      : `开始短休 (${settings.pomodoroShortBreakMinutes}m)`}
                  </button>
                  <button
                    type="button"
                    onClick={() => pomodoro.extendWorkMinutes(5)}
                    className="cursor-pointer rounded-lg bg-ink/8 px-2.5 py-1.5 text-[12px] text-ink/85 transition hover:bg-ink/14"
                  >
                    顺延 5 分钟
                  </button>
                  {pomodoro.boundTaskId && (
                    <button
                      type="button"
                      onClick={() => void pomodoro.completeBoundTaskFromAlert()}
                      className="cursor-pointer rounded-lg bg-success/18 px-2.5 py-1.5 text-[12px] text-success transition hover:bg-success/28"
                    >
                      完成该任务
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={pomodoro.dismissToIdle}
                    className="ml-auto cursor-pointer rounded-lg px-2 py-1.5 text-[11.5px] text-ink/50 hover:bg-ink/8 hover:text-ink"
                  >
                    返回空闲
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void pomodoro.startWork()}
                    className="cursor-pointer rounded-lg bg-accent px-3 py-1.5 text-[12px] font-medium text-accent-fg transition hover:brightness-110"
                  >
                    开始下一轮专注
                  </button>
                  <button
                    type="button"
                    onClick={pomodoro.dismissToIdle}
                    className="cursor-pointer rounded-lg bg-ink/8 px-3 py-1.5 text-[12px] text-ink/75 transition hover:bg-ink/14"
                  >
                    稍后再说
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            {pomodoro.status === 'idle' ? (
              <>
                <button
                  type="button"
                  onClick={() => void pomodoro.startWork()}
                  style={{
                    boxShadow: '0 0 16px color-mix(in srgb, var(--perch-accent) 30%, transparent)'
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-accent px-5 py-1.5 text-[12.5px] font-semibold text-accent-fg transition hover:brightness-110"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  开始专注 ({settings.pomodoroWorkMinutes}m)
                </button>
                <button
                  type="button"
                  onClick={() => pomodoro.startBreak('shortBreak')}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-ink/[0.07] px-3 py-1.5 text-[12px] text-ink/75 transition hover:bg-ink/12 hover:text-ink"
                >
                  <Coffee className="h-3.5 w-3.5" />
                  短休 ({settings.pomodoroShortBreakMinutes}m)
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={pomodoro.togglePause}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-accent px-4 py-1.5 text-[12.5px] font-semibold text-accent-fg transition hover:brightness-110"
                >
                  {pomodoro.status === 'running' ? (
                    <>
                      <Pause className="h-3.5 w-3.5" />
                      暂停
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5 fill-current" />
                      继续
                    </>
                  )}
                </button>

                {pomodoro.phase === 'work' && pomodoro.boundTaskId && (
                  <button
                    type="button"
                    onClick={() => void pomodoro.completeBoundTaskEarly()}
                    title="结算已专注真实时长（满1分钟计入）并完成当前绑定任务"
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-success/18 px-3 py-1.5 text-[12px] text-success transition hover:bg-success/28"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    提前完成任务
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void pomodoro.stopEarly()}
                  title={
                    pomodoro.phase === 'work'
                      ? '结束本轮：满 1 分钟记录真实专注时长，不足 1 分钟忽略'
                      : '结束休息'
                  }
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-ink/[0.08] px-3 py-1.5 text-[12px] text-ink/75 transition hover:bg-ink/14 hover:text-ink"
                >
                  {pomodoro.phase === 'work' ? (
                    <Square className="h-3 w-3 fill-current" />
                  ) : (
                    <RotateCcw className="h-3 w-3" />
                  )}
                  结束本轮
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* 下半区：专注统计卡片组 */}
      <div className="mt-4 grid grid-cols-3 gap-2">
        <div className="perch-card rounded-xl px-3 py-2.5">
          <div className="text-[11px] text-ink/48">今日番茄</div>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-[18px] font-semibold text-ink tabular-nums">
              {stats.todayPomodoros}
            </span>
            <span className="text-[11px] text-accent-text">轮</span>
          </div>
        </div>

        <div className="perch-card rounded-xl px-3 py-2.5">
          <div className="text-[11px] text-ink/48">今日专注</div>
          <div className="mt-1 text-[17px] font-semibold text-ink tabular-nums">
            {stats.todaySeconds >= 60 ? formatDurationShort(stats.todaySeconds) : '0m'}
          </div>
        </div>

        <div className="perch-card rounded-xl px-3 py-2.5">
          <div className="text-[11px] text-ink/48">本周累计</div>
          <div className="mt-1 text-[17px] font-semibold text-ink tabular-nums">
            {stats.weekSeconds >= 60 ? formatDurationShort(stats.weekSeconds) : '0m'}
          </div>
        </div>
      </div>

      {/* 最近 7 日专注微型柱状图 */}
      <div className="perch-card mt-2.5 rounded-xl p-3">
        <div className="flex items-center justify-between">
          <span className="text-[12px] font-medium text-ink/85">近 7 日专注趋势</span>
          <span className="text-[10.5px] text-ink/45">满 1 分钟计入真实耗时</span>
        </div>

        <div className="mt-3 grid h-[78px] grid-cols-7 items-end gap-2">
          {stats.last7Days.map((day, idx) => {
            const isToday = idx === stats.last7Days.length - 1
            const heightPct =
              day.totalMinutes > 0
                ? Math.max(14, Math.round((day.totalMinutes / maxDayMinutes) * 100))
                : 6
            return (
              <div
                key={day.date}
                title={`${day.date}：${day.totalMinutes} 分钟 · ${day.pomodoros} 个完整番茄`}
                className="flex h-full flex-col items-center justify-end gap-1.5"
              >
                <div className="flex h-[54px] w-full items-end justify-center">
                  <div
                    className={clsx(
                      'w-4 rounded-t-md transition-all duration-300',
                      day.totalMinutes > 0
                        ? isToday
                          ? 'bg-accent'
                          : 'bg-accent/50'
                        : 'bg-ink/[0.08]'
                    )}
                    style={{
                      height: `${heightPct}%`,
                      boxShadow:
                        day.totalMinutes > 0 && isToday
                          ? '0 0 10px color-mix(in srgb, var(--perch-accent) 45%, transparent)'
                          : undefined
                    }}
                  />
                </div>
                <span
                  className={clsx(
                    'text-[10.5px]',
                    isToday ? 'font-medium text-accent-text' : 'text-ink/45'
                  )}
                >
                  {isToday ? '今日' : day.shortDay}
                </span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
