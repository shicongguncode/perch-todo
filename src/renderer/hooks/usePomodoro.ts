import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { computeAlarmProgressionMultiplier } from '@shared/domain'
import {
  POMODORO_ALARM_MAX_DURATION_MS,
  POMODORO_ALARM_REPEAT_INTERVAL_MS,
  type AppSettings,
  type RecordFocusSessionInput,
  type TodoItem
} from '@shared/types'
import {
  playBreakCompleteChime,
  playMeditationAlarmChime,
  playPomodoroCompleteChime
} from '../utils/sound'

export type PomodoroPhase = 'work' | 'shortBreak' | 'longBreak'
export type PomodoroStatus = 'idle' | 'running' | 'paused' | 'awaitingAction'
export type PomodoroAwaitingKind = 'work-done' | 'break-done' | null

export interface PomodoroController {
  phase: PomodoroPhase
  status: PomodoroStatus
  awaitingKind: PomodoroAwaitingKind
  boundTaskId: string | null
  boundTaskTitle: string
  totalPhaseSeconds: number
  remainingSeconds: number
  elapsedWorkSeconds: number
  progress: number
  completedRoundsInCycle: number
  recommendLongBreak: boolean
  isExtensionBlock: boolean
  isAlarmRinging: boolean
  bindTask: (taskId: string | null) => void
  startWork: (taskId?: string | null) => Promise<void>
  togglePause: () => void
  stopEarly: () => Promise<void>
  completeBoundTaskEarly: () => Promise<void>
  startBreak: (kind: 'shortBreak' | 'longBreak') => void
  extendWorkMinutes: (minutes?: number) => void
  completeBoundTaskFromAlert: () => Promise<void>
  silenceAlarm: () => void
  dismissToIdle: () => void
}

interface UsePomodoroParams {
  settings: AppSettings
  todos: TodoItem[]
  onRecordSession: (input: RecordFocusSessionInput) => Promise<{
    recorded: boolean
    recordedSeconds: number
    pomodoroDelta: number
  }>
  onCompleteTodo: (id: string) => Promise<void>
  onToast: (message: string) => void
}

export function formatTimerClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds))
  const mins = Math.floor(clamped / 60)
  const secs = clamped % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export function usePomodoro({
  settings,
  todos,
  onRecordSession,
  onCompleteTodo,
  onToast
}: UsePomodoroParams): PomodoroController {
  const [phase, setPhase] = useState<PomodoroPhase>('work')
  const [status, setStatus] = useState<PomodoroStatus>('idle')
  const [awaitingKind, setAwaitingKind] = useState<PomodoroAwaitingKind>(null)
  const [boundTaskId, setBoundTaskId] = useState<string | null>(null)
  const [boundTaskTitleSnapshot, setBoundTaskTitleSnapshot] = useState<string>('自由专注')
  const [totalPhaseSeconds, setTotalPhaseSeconds] = useState<number>(
    settings.pomodoroWorkMinutes * 60
  )
  const [remainingSeconds, setRemainingSeconds] = useState<number>(
    settings.pomodoroWorkMinutes * 60
  )
  const [elapsedWorkSeconds, setElapsedWorkSeconds] = useState<number>(0)
  const [completedRoundsInCycle, setCompletedRoundsInCycle] = useState<number>(0)
  const [isExtensionBlock, setIsExtensionBlock] = useState<boolean>(false)
  const [isAlarmRinging, setIsAlarmRinging] = useState<boolean>(false)

  // 时间戳驱动防漂移 refs
  const sessionStartedIsoRef = useRef<string | null>(null)
  const segmentStartedMsRef = useRef<number | null>(null)
  const accumulatedElapsedRef = useRef<number>(0)
  const targetEndMsRef = useRef<number | null>(null)
  const settledCurrentRoundRef = useRef<boolean>(false)

  // 持续闹钟循环控制 refs
  const alarmIntervalRef = useRef<number | null>(null)
  const alarmTimeoutRef = useRef<number | null>(null)
  const soundSettingsRef = useRef({
    soundEnabled: settings.soundEnabled,
    soundPreset: settings.soundPreset,
    pomodoroAlarmMode: settings.pomodoroAlarmMode,
    soundVolume: settings.soundVolume
  })
  soundSettingsRef.current = {
    soundEnabled: settings.soundEnabled,
    soundPreset: settings.soundPreset,
    pomodoroAlarmMode: settings.pomodoroAlarmMode,
    soundVolume: settings.soundVolume
  }

  const stopAlarmLoop = useCallback(() => {
    if (alarmIntervalRef.current !== null) {
      window.clearInterval(alarmIntervalRef.current)
      alarmIntervalRef.current = null
    }
    if (alarmTimeoutRef.current !== null) {
      window.clearTimeout(alarmTimeoutRef.current)
      alarmTimeoutRef.current = null
    }
    setIsAlarmRinging(false)
  }, [])

  const triggerCompletionSound = useCallback(
    (kind: 'work-done' | 'break-done') => {
      stopAlarmLoop()
      const { soundEnabled, soundPreset, pomodoroAlarmMode, soundVolume } = soundSettingsRef.current
      if (!soundEnabled) return

      if (pomodoroAlarmMode === 'alarm') {
        let strikeIndex = 0
        playMeditationAlarmChime(
          kind,
          soundVolume,
          soundPreset,
          computeAlarmProgressionMultiplier(strikeIndex)
        )
        setIsAlarmRinging(true)

        alarmIntervalRef.current = window.setInterval(() => {
          const latest = soundSettingsRef.current
          if (!latest.soundEnabled || latest.pomodoroAlarmMode !== 'alarm') {
            stopAlarmLoop()
            return
          }
          strikeIndex += 1
          playMeditationAlarmChime(
            kind,
            latest.soundVolume,
            latest.soundPreset,
            computeAlarmProgressionMultiplier(strikeIndex)
          )
        }, POMODORO_ALARM_REPEAT_INTERVAL_MS)

        alarmTimeoutRef.current = window.setTimeout(() => {
          stopAlarmLoop()
        }, POMODORO_ALARM_MAX_DURATION_MS)
      } else if (kind === 'work-done') {
        playPomodoroCompleteChime(soundVolume, soundPreset)
      } else {
        playBreakCompleteChime(soundVolume, soundPreset)
      }
    },
    [stopAlarmLoop]
  )

  // 状态离开等待确认、关闭提示音或切回单次模式时立即静音
  useEffect(() => {
    if (
      status !== 'awaitingAction' ||
      !settings.soundEnabled ||
      settings.pomodoroAlarmMode !== 'alarm'
    ) {
      stopAlarmLoop()
    }
  }, [status, settings.soundEnabled, settings.pomodoroAlarmMode, stopAlarmLoop])

  useEffect(() => () => stopAlarmLoop(), [stopAlarmLoop])

  const boundTask = useMemo(
    () => (boundTaskId ? todos.find((t) => t.id === boundTaskId) ?? null : null),
    [todos, boundTaskId]
  )

  const boundTaskTitle = boundTask ? boundTask.title : boundTaskTitleSnapshot

  // 空闲态下同步设置中的专注时长
  useEffect(() => {
    if (status === 'idle' && phase === 'work') {
      const nextTotal = settings.pomodoroWorkMinutes * 60
      setTotalPhaseSeconds(nextTotal)
      setRemainingSeconds(nextTotal)
    }
  }, [settings.pomodoroWorkMinutes, status, phase])

  const getCurrentElapsedSeconds = useCallback((): number => {
    if (status === 'running' && segmentStartedMsRef.current !== null) {
      const deltaSec = (Date.now() - segmentStartedMsRef.current) / 1000
      return Math.max(0, Math.floor(accumulatedElapsedRef.current + deltaSec))
    }
    return Math.max(0, Math.floor(accumulatedElapsedRef.current))
  }, [status])

  const settleCurrentWorkIfNeeded = useCallback(
    async (isNaturalCompletion: boolean, overrideElapsed?: number) => {
      if (phase !== 'work' || settledCurrentRoundRef.current) {
        return { recorded: false, recordedSeconds: 0, pomodoroDelta: 0 }
      }
      settledCurrentRoundRef.current = true

      const elapsed =
        overrideElapsed !== undefined ? overrideElapsed : getCurrentElapsedSeconds()
      const startedAt = sessionStartedIsoRef.current || new Date().toISOString()
      const endedAt = new Date().toISOString()

      // 顺延块只累计真实专注时长，不再重复加整番茄
      const effectiveNatural = isNaturalCompletion && !isExtensionBlock

      const result = await onRecordSession({
        taskId: boundTaskId,
        taskTitleSnapshot: boundTaskTitle,
        startedAt,
        endedAt,
        elapsedSeconds: elapsed,
        isNaturalCompletion: effectiveNatural
      })
      return result
    },
    [phase, getCurrentElapsedSeconds, isExtensionBlock, onRecordSession, boundTaskId, boundTaskTitle]
  )

  // 主计时循环（250ms 刷新一次以保证切秒零卡顿，实际值由系统时间戳计算）
  useEffect(() => {
    if (status !== 'running' || targetEndMsRef.current === null) return

    const tick = () => {
      if (targetEndMsRef.current === null) return
      const nowMs = Date.now()
      const remain = Math.max(0, Math.ceil((targetEndMsRef.current - nowMs) / 1000))
      setRemainingSeconds(remain)

      if (phase === 'work' && segmentStartedMsRef.current !== null) {
        const elapsed = Math.floor(
          accumulatedElapsedRef.current + (nowMs - segmentStartedMsRef.current) / 1000
        )
        setElapsedWorkSeconds(elapsed)
      }

      if (remain <= 0) {
        const finalElapsed =
          phase === 'work'
            ? Math.max(
                totalPhaseSeconds,
                Math.floor(
                  accumulatedElapsedRef.current +
                    (segmentStartedMsRef.current ? (nowMs - segmentStartedMsRef.current) / 1000 : 0)
                )
              )
            : 0

        targetEndMsRef.current = null
        segmentStartedMsRef.current = null
        accumulatedElapsedRef.current = finalElapsed
        setStatus('awaitingAction')

        if (phase === 'work') {
          setAwaitingKind('work-done')
          if (!isExtensionBlock) {
            setCompletedRoundsInCycle((prev) => prev + 1)
          }
          triggerCompletionSound('work-done')
          window.perchApi.notifyPomodoroEvent(
            'PerchTodo · 专注时间到',
            `已完成「${boundTaskTitle}」，请选择休息、顺延或完成任务`
          )
          void settleCurrentWorkIfNeeded(true, finalElapsed)
        } else {
          setAwaitingKind('break-done')
          triggerCompletionSound('break-done')
          window.perchApi.notifyPomodoroEvent(
            'PerchTodo · 休息结束',
            '准备好开启下一轮番茄专注了吗？'
          )
        }
      }
    }

    tick()
    const id = window.setInterval(tick, 250)
    return () => window.clearInterval(id)
  }, [
    status,
    phase,
    totalPhaseSeconds,
    isExtensionBlock,
    triggerCompletionSound,
    boundTaskTitle,
    settleCurrentWorkIfNeeded
  ])

  const bindTask = useCallback(
    (taskId: string | null) => {
      setBoundTaskId(taskId)
      if (!taskId) {
        setBoundTaskTitleSnapshot('自由专注')
      } else {
        const found = todos.find((t) => t.id === taskId)
        setBoundTaskTitleSnapshot(found ? found.title : '自由专注')
      }
    },
    [todos]
  )

  const startWork = useCallback(
    async (taskIdArg?: string | null) => {
      stopAlarmLoop()
      // 如果当前正在进行另一轮工作，先结算已满 60 秒的专注时长
      if (phase === 'work' && (status === 'running' || status === 'paused')) {
        await settleCurrentWorkIfNeeded(false)
      }

      const targetTaskId = taskIdArg !== undefined ? taskIdArg : boundTaskId
      setBoundTaskId(targetTaskId)
      if (targetTaskId) {
        const found = todos.find((t) => t.id === targetTaskId)
        setBoundTaskTitleSnapshot(found ? found.title : '自由专注')
      } else {
        setBoundTaskTitleSnapshot('自由专注')
      }

      const durationSec = Math.max(1, settings.pomodoroWorkMinutes) * 60
      const nowMs = Date.now()
      sessionStartedIsoRef.current = new Date(nowMs).toISOString()
      segmentStartedMsRef.current = nowMs
      accumulatedElapsedRef.current = 0
      targetEndMsRef.current = nowMs + durationSec * 1000
      settledCurrentRoundRef.current = false

      setIsExtensionBlock(false)
      setPhase('work')
      setAwaitingKind(null)
      setTotalPhaseSeconds(durationSec)
      setRemainingSeconds(durationSec)
      setElapsedWorkSeconds(0)
      setStatus('running')
    },
    [
      stopAlarmLoop,
      phase,
      status,
      settleCurrentWorkIfNeeded,
      boundTaskId,
      todos,
      settings.pomodoroWorkMinutes
    ]
  )

  const togglePause = useCallback(() => {
    if (status === 'running') {
      const nowMs = Date.now()
      if (segmentStartedMsRef.current !== null) {
        accumulatedElapsedRef.current += (nowMs - segmentStartedMsRef.current) / 1000
        segmentStartedMsRef.current = null
      }
      if (targetEndMsRef.current !== null) {
        const remain = Math.max(1, Math.ceil((targetEndMsRef.current - nowMs) / 1000))
        setRemainingSeconds(remain)
        targetEndMsRef.current = null
      }
      setElapsedWorkSeconds(Math.floor(accumulatedElapsedRef.current))
      setStatus('paused')
    } else if (status === 'paused') {
      const nowMs = Date.now()
      segmentStartedMsRef.current = nowMs
      targetEndMsRef.current = nowMs + remainingSeconds * 1000
      setStatus('running')
    }
  }, [status, remainingSeconds])

  const resetToIdleWork = useCallback(() => {
    stopAlarmLoop()
    targetEndMsRef.current = null
    segmentStartedMsRef.current = null
    accumulatedElapsedRef.current = 0
    sessionStartedIsoRef.current = null
    settledCurrentRoundRef.current = false
    const workSec = Math.max(1, settings.pomodoroWorkMinutes) * 60
    setPhase('work')
    setStatus('idle')
    setAwaitingKind(null)
    setIsExtensionBlock(false)
    setTotalPhaseSeconds(workSec)
    setRemainingSeconds(workSec)
    setElapsedWorkSeconds(0)
  }, [stopAlarmLoop, settings.pomodoroWorkMinutes])

  const stopEarly = useCallback(async () => {
    if (phase === 'work' && (status === 'running' || status === 'paused')) {
      const res = await settleCurrentWorkIfNeeded(false)
      if (res.recorded) {
        const mins = Math.floor(res.recordedSeconds / 60)
        onToast(`已记录 ${mins} 分钟专注时长`)
      } else {
        onToast('专注不足 1 分钟，未计入统计')
      }
    }
    resetToIdleWork()
  }, [phase, status, settleCurrentWorkIfNeeded, onToast, resetToIdleWork])

  const completeBoundTaskEarly = useCallback(async () => {
    const taskIdToComplete = boundTaskId
    if (phase === 'work' && (status === 'running' || status === 'paused')) {
      const res = await settleCurrentWorkIfNeeded(false)
      if (res.recorded) {
        const mins = Math.floor(res.recordedSeconds / 60)
        onToast(`任务已完成，并累计 ${mins} 分钟专注`)
      } else {
        onToast('任务已标记完成（不足 1 分钟未计专注）')
      }
    }
    if (taskIdToComplete) {
      await onCompleteTodo(taskIdToComplete)
      setBoundTaskId(null)
      setBoundTaskTitleSnapshot('自由专注')
    }
    resetToIdleWork()
  }, [boundTaskId, phase, status, settleCurrentWorkIfNeeded, onToast, onCompleteTodo, resetToIdleWork])

  const startBreak = useCallback(
    (kind: 'shortBreak' | 'longBreak') => {
      stopAlarmLoop()
      const mins =
        kind === 'longBreak'
          ? settings.pomodoroLongBreakMinutes
          : settings.pomodoroShortBreakMinutes
      const durationSec = Math.max(1, mins) * 60
      const nowMs = Date.now()
      sessionStartedIsoRef.current = new Date(nowMs).toISOString()
      segmentStartedMsRef.current = nowMs
      accumulatedElapsedRef.current = 0
      targetEndMsRef.current = nowMs + durationSec * 1000
      settledCurrentRoundRef.current = true

      if (kind === 'longBreak') {
        setCompletedRoundsInCycle(0)
      }
      setIsExtensionBlock(false)
      setPhase(kind)
      setAwaitingKind(null)
      setTotalPhaseSeconds(durationSec)
      setRemainingSeconds(durationSec)
      setStatus('running')
    },
    [stopAlarmLoop, settings.pomodoroLongBreakMinutes, settings.pomodoroShortBreakMinutes]
  )

  const extendWorkMinutes = useCallback(
    (minutes = 5) => {
      stopAlarmLoop()
      const durationSec = Math.max(1, minutes) * 60
      const nowMs = Date.now()
      sessionStartedIsoRef.current = new Date(nowMs).toISOString()
      segmentStartedMsRef.current = nowMs
      accumulatedElapsedRef.current = 0
      targetEndMsRef.current = nowMs + durationSec * 1000
      settledCurrentRoundRef.current = false

      setIsExtensionBlock(true)
      setPhase('work')
      setAwaitingKind(null)
      setTotalPhaseSeconds(durationSec)
      setRemainingSeconds(durationSec)
      setElapsedWorkSeconds(0)
      setStatus('running')
    },
    [stopAlarmLoop]
  )

  const completeBoundTaskFromAlert = useCallback(async () => {
    if (boundTaskId) {
      await onCompleteTodo(boundTaskId)
      onToast('已标记绑定任务完成')
      setBoundTaskId(null)
      setBoundTaskTitleSnapshot('自由专注')
    }
    resetToIdleWork()
  }, [boundTaskId, onCompleteTodo, onToast, resetToIdleWork])

  const progress =
    totalPhaseSeconds > 0
      ? Math.max(0, Math.min(1, (totalPhaseSeconds - remainingSeconds) / totalPhaseSeconds))
      : 0

  const recommendLongBreak =
    completedRoundsInCycle > 0 &&
    completedRoundsInCycle % Math.max(1, settings.pomodoroLongBreakInterval) === 0

  return {
    phase,
    status,
    awaitingKind,
    boundTaskId,
    boundTaskTitle,
    totalPhaseSeconds,
    remainingSeconds,
    elapsedWorkSeconds,
    progress,
    completedRoundsInCycle,
    recommendLongBreak,
    isExtensionBlock,
    isAlarmRinging,
    bindTask,
    startWork,
    togglePause,
    stopEarly,
    completeBoundTaskEarly,
    startBreak,
    extendWorkMinutes,
    completeBoundTaskFromAlert,
    silenceAlarm: stopAlarmLoop,
    dismissToIdle: resetToIdleWork
  }
}
