import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Bell, Check, Clock } from 'lucide-react'
import {
  isTodoOverdue,
  shouldScheduleAutoHideOnLeave,
  type AutoHideGuardState
} from '@shared/domain'
import { DEFAULT_WALLPAPER_PALETTE } from '@shared/theme'
import { applyThemeToDocument } from '../utils/theme'
import {
  createDefaultStoreData,
  type AppSettings,
  type CreateTodoInput,
  type RecordFocusSessionInput,
  type ReminderAlertPayload,
  type StoreData,
  type UpdateTodoInput,
  type WallpaperThemePalette
} from '@shared/types'
import { usePomodoro } from '../hooks/usePomodoro'
import { playDueReminderChime } from '../utils/sound'
import { ArchiveView } from './ArchiveView'
import { MiniCapsule } from './MiniCapsule'
import { PomodoroView } from './PomodoroView'
import { QuickAddBar } from './QuickAddBar'
import { SettingsView } from './SettingsView'
import { TopNavBar, type NavTab } from './TopNavBar'
import { TodoListView } from './TodoListView'

function isNativePickerActive(): boolean {
  const el = document.activeElement
  if (!el) return false
  if (el instanceof HTMLSelectElement) return true
  if (el instanceof HTMLInputElement) {
    return el.type === 'date' || el.type === 'time' || el.type === 'datetime-local'
  }
  return false
}

export const FloatingShell: React.FC = () => {
  const [store, setStore] = useState<StoreData>(() => createDefaultStoreData())
  const [wallpaperPalette, setWallpaperPalette] = useState<WallpaperThemePalette>(
    DEFAULT_WALLPAPER_PALETTE
  )
  const [dataDir, setDataDir] = useState<string>('')
  const [now, setNow] = useState<Date>(() => new Date())
  const [activeTab, setActiveTab] = useState<NavTab>('today')
  const [expanded, setExpanded] = useState<boolean>(false)
  const [reminderQueue, setReminderQueue] = useState<ReminderAlertPayload[]>([])
  const [highlightedTodoId, setHighlightedTodoId] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const quickAddInputRef = useRef<HTMLInputElement | null>(null)
  const hoverOpenTimerRef = useRef<number | null>(null)
  const hoverCloseTimerRef = useRef<number | null>(null)
  const toastTimerRef = useRef<number | null>(null)
  const expandedRef = useRef<boolean>(false)
  const isDraggingRef = useRef<boolean>(false)
  const isPointerButtonDownRef = useRef<boolean>(false)
  const isPointerOverSurfaceRef = useRef<boolean>(false)
  const pointerEnteredPanelRef = useRef<boolean>(false)
  const hasQuickAddDraftRef = useRef<boolean>(false)
  const isInlineEditingRef = useRef<boolean>(false)
  const isRecordingShortcutRef = useRef<boolean>(false)
  const lastIgnoreMouseRef = useRef<boolean | null>(null)
  const settingsRef = useRef<AppSettings>(store.settings)

  useEffect(() => {
    settingsRef.current = store.settings
  }, [store.settings])

  useEffect(() => {
    expandedRef.current = expanded
  }, [expanded])

  // 主题、壁纸色板与背景不透明度实时同步到文档根元素（含 Portal 弹窗）
  useLayoutEffect(() => {
    applyThemeToDocument(
      store.settings.theme,
      wallpaperPalette,
      store.settings.opacity,
      store.settings.opaqueWhenCollapsed
    )
  }, [
    store.settings.theme,
    wallpaperPalette,
    store.settings.opacity,
    store.settings.opaqueWhenCollapsed
  ])

  const showToast = useCallback((message: string) => {
    setToast(message)
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null)
    }, 2800)
  }, [])

  const setIgnoreMouse = useCallback((ignore: boolean) => {
    const effective = isDraggingRef.current ? false : ignore
    if (lastIgnoreMouseRef.current === effective) return
    lastIgnoreMouseRef.current = effective
    window.perchApi.setIgnoreMouseEvents(effective)
  }, [])

  const cancelAutoHideTimer = useCallback(() => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current)
      hoverCloseTimerRef.current = null
    }
  }, [])

  const clearHoverTimers = useCallback(() => {
    if (hoverOpenTimerRef.current !== null) {
      window.clearTimeout(hoverOpenTimerRef.current)
      hoverOpenTimerRef.current = null
    }
    cancelAutoHideTimer()
  }, [cancelAutoHideTimer])

  const collapsePanel = useCallback(() => {
    clearHoverTimers()
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur()
    }
    pointerEnteredPanelRef.current = false
    isPointerOverSurfaceRef.current = false
    isPointerButtonDownRef.current = false
    hasQuickAddDraftRef.current = false
    isInlineEditingRef.current = false
    expandedRef.current = false
    setExpanded(false)
    setIgnoreMouse(true)
  }, [clearHoverTimers, setIgnoreMouse])

  const buildAutoHideGuardState = useCallback((): AutoHideGuardState => {
    const s = settingsRef.current
    return {
      pinned: s.pinned,
      autoHideOnMouseLeave: s.autoHideOnMouseLeave,
      pointerEnteredPanel: pointerEnteredPanelRef.current,
      isDragging: isDraggingRef.current,
      isPointerButtonDown: isPointerButtonDownRef.current,
      hasQuickAddDraft: hasQuickAddDraftRef.current,
      isInlineEditing: isInlineEditingRef.current,
      isRecordingShortcut: isRecordingShortcutRef.current,
      hasOpenPopover: Boolean(
        document.querySelector('[data-perch-popover="true"], [data-reminder-popover="true"]')
      ),
      hasNativePickerFocus: isNativePickerActive()
    }
  }, [])

  const scheduleAutoHideIfNeeded = useCallback(() => {
    if (!expandedRef.current) return
    if (isPointerOverSurfaceRef.current) return
    if (!shouldScheduleAutoHideOnLeave(buildAutoHideGuardState())) return
    // 已在倒计时则不重复重置
    if (hoverCloseTimerRef.current !== null) return

    const delay = settingsRef.current.hoverCloseDelayMs
    hoverCloseTimerRef.current = window.setTimeout(() => {
      hoverCloseTimerRef.current = null
      if (!expandedRef.current || isPointerOverSurfaceRef.current) return
      if (!shouldScheduleAutoHideOnLeave(buildAutoHideGuardState())) return
      collapsePanel()
    }, delay)
  }, [buildAutoHideGuardState, collapsePanel])

  // 关闭移出自动隐藏或进入钉住态时，立刻取消残留关闭计时器
  useEffect(() => {
    if (store.settings.pinned || !store.settings.autoHideOnMouseLeave) {
      cancelAutoHideTimer()
    }
  }, [store.settings.pinned, store.settings.autoHideOnMouseLeave, cancelAutoHideTimer])

  // 切换为点击展开模式时，清除可能尚未触发的悬停打开计时器
  useEffect(() => {
    if (store.settings.openTriggerMode === 'click' && hoverOpenTimerRef.current !== null) {
      window.clearTimeout(hoverOpenTimerRef.current)
      hoverOpenTimerRef.current = null
    }
  }, [store.settings.openTriggerMode])

  // 实时时钟每 15s 刷新一次以同步逾期与日期标签
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15_000)
    return () => window.clearInterval(id)
  }, [])

  // 加载初始状态并订阅主进程推送
  useEffect(() => {
    void window.perchApi.getState().then((initial) => {
      setStore(initial)
      if (initial.settings.pinned) {
        expandedRef.current = true
        setExpanded(true)
      }
    })
    void window.perchApi.getDataDir().then(setDataDir)
    void window.perchApi.getWallpaperTheme().then(setWallpaperPalette)

    const unsubState = window.perchApi.onStateChanged((nextData) => {
      setStore(nextData)
    })

    const unsubWallpaper = window.perchApi.onWallpaperThemeChanged((nextPalette) => {
      setWallpaperPalette(nextPalette)
    })

    const unsubReminder = window.perchApi.onReminderTriggered((payload) => {
      setReminderQueue((prev) => {
        if (prev.some((item) => item.todoId === payload.todoId && item.reminderKey === payload.reminderKey)) {
          return prev
        }
        return [payload, ...prev]
      })
      if (settingsRef.current.soundEnabled) {
        playDueReminderChime()
      }
    })

    const unsubWindowCmd = window.perchApi.onWindowCommand((cmd) => {
      if (cmd.type === 'toggle-expand') {
        clearHoverTimers()
        if (settingsRef.current.pinned) {
          expandedRef.current = true
          setExpanded(true)
          window.setTimeout(() => quickAddInputRef.current?.focus(), 60)
          return
        }
        if (expandedRef.current) {
          collapsePanel()
        } else {
          // 快捷键/托盘唤起时指针可能原本在面板外，暂不触发移出隐藏，待指针移入再移出或失焦/Esc收起
          pointerEnteredPanelRef.current = false
          isPointerOverSurfaceRef.current = false
          expandedRef.current = true
          setExpanded(true)
          setIgnoreMouse(false)
          window.setTimeout(() => quickAddInputRef.current?.focus(), 80)
        }
      } else if (cmd.type === 'expand') {
        clearHoverTimers()
        pointerEnteredPanelRef.current = false
        isPointerOverSurfaceRef.current = false
        expandedRef.current = true
        setExpanded(true)
        setIgnoreMouse(false)
      } else if (cmd.type === 'collapse') {
        if (!settingsRef.current.pinned) {
          collapsePanel()
        }
      } else if (cmd.type === 'focus-todo' && cmd.todoId) {
        clearHoverTimers()
        pointerEnteredPanelRef.current = false
        isPointerOverSurfaceRef.current = false
        setActiveTab('today')
        expandedRef.current = true
        setExpanded(true)
        setIgnoreMouse(false)
        setHighlightedTodoId(cmd.todoId)
        window.setTimeout(() => setHighlightedTodoId(null), 4000)
      } else if (cmd.type === 'window-blurred') {
        if (
          !settingsRef.current.pinned &&
          !isDraggingRef.current &&
          !isRecordingShortcutRef.current
        ) {
          collapsePanel()
        }
      } else if (cmd.type === 'cursor-left-window') {
        isPointerOverSurfaceRef.current = false
        if (hoverOpenTimerRef.current !== null) {
          window.clearTimeout(hoverOpenTimerRef.current)
          hoverOpenTimerRef.current = null
        }
        if (!isDraggingRef.current && !isPointerButtonDownRef.current) {
          setIgnoreMouse(true)
        }
        if (!isDraggingRef.current) {
          scheduleAutoHideIfNeeded()
        }
      }
    })

    return () => {
      unsubState()
      unsubWallpaper()
      unsubReminder()
      unsubWindowCmd()
    }
  }, [clearHoverTimers, collapsePanel, setIgnoreMouse])

  // 全局鼠标穿透检测 + 指针进入/移出交互面追踪
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      // 实时用 OS 真按键掩码自愈，防止在窗口内按下、拖出窗口外松手漏收 pointerup 导致卡死
      isPointerButtonDownRef.current = e.buttons !== 0

      if (isDraggingRef.current) {
        setIgnoreMouse(false)
        return
      }
      const target = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null
      const overSurface = Boolean(target?.closest('[data-interactive-surface="true"]'))
      setIgnoreMouse(!overSurface)

      if (expandedRef.current) {
        if (overSurface) {
          isPointerOverSurfaceRef.current = true
          pointerEnteredPanelRef.current = true
          cancelAutoHideTimer()
        } else {
          isPointerOverSurfaceRef.current = false
          scheduleAutoHideIfNeeded()
        }
      }
    }

    const onDocLeave = (e: MouseEvent) => {
      isPointerButtonDownRef.current = e.buttons !== 0
      isPointerOverSurfaceRef.current = false
      if (!isDraggingRef.current) {
        setIgnoreMouse(true)
        scheduleAutoHideIfNeeded()
      }
    }

    const onPointerDown = (e: PointerEvent) => {
      isPointerButtonDownRef.current = e.buttons !== 0
      if (isPointerButtonDownRef.current) {
        cancelAutoHideTimer()
      }
    }

    const onPointerUp = (e: PointerEvent) => {
      isPointerButtonDownRef.current = e.buttons !== 0
      // 例如按住设置滑块拖出面板后松手，或点击面板外关闭提醒浮层后，重新检查是否需要收起
      window.setTimeout(() => {
        if (!isPointerOverSurfaceRef.current) {
          scheduleAutoHideIfNeeded()
        }
      }, 0)
    }

    window.addEventListener('mousemove', onMouseMove)
    document.addEventListener('mouseleave', onDocLeave)
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('pointerup', onPointerUp, true)
    window.addEventListener('pointercancel', onPointerUp, true)
    return () => {
      window.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('mouseleave', onDocLeave)
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('pointerup', onPointerUp, true)
      window.removeEventListener('pointercancel', onPointerUp, true)
    }
  }, [cancelAutoHideTimer, scheduleAutoHideIfNeeded, setIgnoreMouse])

  // Esc 快捷键收起（未钉住态且非快捷键录制中）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        expanded &&
        !store.settings.pinned &&
        !isRecordingShortcutRef.current
      ) {
        collapsePanel()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [expanded, store.settings.pinned, collapsePanel])

  const handleRecordSession = useCallback(async (input: RecordFocusSessionInput) => {
    const result = await window.perchApi.recordFocusSession(input)
    return {
      recorded: result.recorded,
      recordedSeconds: result.recordedSeconds,
      pomodoroDelta: result.pomodoroDelta
    }
  }, [])

  const handleCompleteTodo = useCallback(async (id: string) => {
    await window.perchApi.updateTodo(id, { completed: true })
  }, [])

  const pomodoro = usePomodoro({
    settings: store.settings,
    todos: store.todos,
    onRecordSession: handleRecordSession,
    onCompleteTodo: handleCompleteTodo,
    onToast: showToast
  })

  const activeReminder = reminderQueue[0] ?? null

  const removeReminderFromQueue = useCallback((todoId: string) => {
    setReminderQueue((prev) => prev.filter((item) => item.todoId !== todoId))
  }, [])

  const handleReminderComplete = useCallback(
    async (todoId: string) => {
      await window.perchApi.updateTodo(todoId, { completed: true })
      removeReminderFromQueue(todoId)
      showToast('已标记完成')
    },
    [removeReminderFromQueue, showToast]
  )

  const handleReminderSnooze = useCallback(
    async (todoId: string, minutes: number) => {
      await window.perchApi.snoozeReminder(todoId, minutes)
      removeReminderFromQueue(todoId)
      showToast(minutes >= 60 ? '已延后 1 小时提醒' : `已延后 ${minutes} 分钟提醒`)
    },
    [removeReminderFromQueue, showToast]
  )

  const handleReminderDismiss = useCallback(
    async (todoId: string, reminderKey: string) => {
      await window.perchApi.dismissReminder(todoId, reminderKey)
      removeReminderFromQueue(todoId)
    },
    [removeReminderFromQueue]
  )

  const handleCreateTodo = useCallback(async (input: CreateTodoInput) => {
    await window.perchApi.createTodo(input)
  }, [])

  const handleUpdateTodo = useCallback(async (id: string, patch: UpdateTodoInput) => {
    await window.perchApi.updateTodo(id, patch)
  }, [])

  const handleToggleComplete = useCallback(async (id: string) => {
    await window.perchApi.toggleTodoCompleted(id)
  }, [])

  const handleDeleteTodo = useCallback(async (id: string) => {
    await window.perchApi.deleteTodo(id)
  }, [])

  const handleArchiveCompleted = useCallback(
    async (ids?: string[]) => {
      const count = await window.perchApi.archiveCompleted(ids)
      if (count > 0) {
        showToast(`已归档 ${count} 项已完成待办`)
      }
    },
    [showToast]
  )

  const handleRestoreTodo = useCallback(
    async (id: string) => {
      await window.perchApi.restoreTodo(id)
      showToast('已恢复至待办列表')
    },
    [showToast]
  )

  const handleClearArchived = useCallback(async () => {
    const removed = await window.perchApi.clearArchived()
    if (removed > 0) showToast(`已清空 ${removed} 条归档记录`)
  }, [showToast])

  const handleStartPomodoroForTodo = useCallback(
    async (todoId: string) => {
      await pomodoro.startWork(todoId)
      showToast('已开启任务专注')
      // 未钉住时自动收拢至顶部迷你专注胶囊
      if (!store.settings.pinned) {
        collapsePanel()
      }
    },
    [pomodoro, showToast, store.settings.pinned, collapsePanel]
  )

  const handleTogglePinned = useCallback(async () => {
    const nextPinned = !store.settings.pinned
    await window.perchApi.setPinned(nextPinned)
    if (nextPinned) {
      cancelAutoHideTimer()
      expandedRef.current = true
      setExpanded(true)
      showToast('已钉住桌面：拖动顶部可自由摆放')
    } else {
      showToast('已恢复顶部停靠模式')
    }
  }, [store.settings.pinned, cancelAutoHideTimer, showToast])

  const handleUpdateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    await window.perchApi.updateSettings(patch)
  }, [])

  const handleSetShortcut = useCallback(
    async (accel: string) => {
      const res = await window.perchApi.setGlobalShortcut(accel)
      if (res.ok) {
        showToast(res.shortcut ? `全局快捷键已更新为 ${res.shortcut}` : '已关闭全局唤起快捷键')
      }
      return res
    },
    [showToast]
  )

  const handleResetPosition = useCallback(async () => {
    await window.perchApi.resetWindowPosition()
    showToast('已重置回默认顶边位置（自动避让中置栏）')
  }, [showToast])

  const handleExportBackup = useCallback(async () => {
    const res = await window.perchApi.exportBackup()
    if (res.ok) showToast('JSON 备份已导出')
    else if (!res.canceled && res.error) showToast(`导出失败：${res.error}`)
  }, [showToast])

  const handleImportBackup = useCallback(async () => {
    const res = await window.perchApi.importBackup()
    if (res.ok) showToast('数据备份已导入恢复')
    else if (!res.canceled && res.error) showToast(`导入失败：${res.error}`)
  }, [showToast])

  const handleOpenDataDir = useCallback(async () => {
    await window.perchApi.openDataDir()
  }, [])

  const handleRefreshWallpaperTheme = useCallback(async () => {
    const next = await window.perchApi.refreshWallpaperTheme()
    setWallpaperPalette(next)
    showToast(next.source === 'wallpaper' ? '已根据当前桌面壁纸更新配色' : '未检测到壁纸，已使用默认靛紫配色')
  }, [showToast])

  // 胶囊悬停展开（按配置的打开方式与悬停延迟生效）
  const handleCapsuleHoverEnter = useCallback(() => {
    if (isDraggingRef.current) return
    if (settingsRef.current.openTriggerMode !== 'hover') return
    clearHoverTimers()

    const delay = settingsRef.current.hoverOpenDelayMs
    const openFromHover = () => {
      if (isDraggingRef.current || settingsRef.current.openTriggerMode !== 'hover') return
      pointerEnteredPanelRef.current = true
      isPointerOverSurfaceRef.current = true
      expandedRef.current = true
      setIgnoreMouse(false)
      setExpanded(true)
    }

    if (delay <= 0) {
      openFromHover()
      return
    }
    hoverOpenTimerRef.current = window.setTimeout(() => {
      hoverOpenTimerRef.current = null
      openFromHover()
    }, delay)
  }, [clearHoverTimers, setIgnoreMouse])

  const handleCapsuleHoverLeave = useCallback(() => {
    if (hoverOpenTimerRef.current !== null) {
      window.clearTimeout(hoverOpenTimerRef.current)
      hoverOpenTimerRef.current = null
    }
  }, [])

  const handlePanelMouseEnter = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      isPointerButtonDownRef.current = e.buttons !== 0
      isPointerOverSurfaceRef.current = true
      pointerEnteredPanelRef.current = true
      cancelAutoHideTimer()
    },
    [cancelAutoHideTimer]
  )

  const handlePanelMouseLeave = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      isPointerButtonDownRef.current = e.buttons !== 0
      isPointerOverSurfaceRef.current = false
      scheduleAutoHideIfNeeded()
    },
    [scheduleAutoHideIfNeeded]
  )

  const handleDragStateChange = useCallback(
    (dragging: boolean) => {
      isDraggingRef.current = dragging
      clearHoverTimers()
      if (dragging) {
        setIgnoreMouse(false)
      } else if (!isPointerOverSurfaceRef.current) {
        scheduleAutoHideIfNeeded()
      }
    },
    [clearHoverTimers, scheduleAutoHideIfNeeded, setIgnoreMouse]
  )

  const handleQuickAddDraftChange = useCallback(
    (hasDraft: boolean) => {
      hasQuickAddDraftRef.current = hasDraft
      if (hasDraft) {
        cancelAutoHideTimer()
      } else if (!isPointerOverSurfaceRef.current) {
        scheduleAutoHideIfNeeded()
      }
    },
    [cancelAutoHideTimer, scheduleAutoHideIfNeeded]
  )

  const handleInlineEditingChange = useCallback(
    (editing: boolean) => {
      isInlineEditingRef.current = editing
      if (editing) {
        cancelAutoHideTimer()
      } else if (!isPointerOverSurfaceRef.current) {
        scheduleAutoHideIfNeeded()
      }
    },
    [cancelAutoHideTimer, scheduleAutoHideIfNeeded]
  )

  const existingTags = useMemo(() => {
    const set = new Set<string>()
    for (const todo of store.todos) {
      if (!todo.archived) {
        for (const tag of todo.tags) set.add(tag)
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'zh-CN'))
  }, [store.todos])

  const overdueCount = useMemo(
    () => store.todos.filter((t) => isTodoOverdue(t, now)).length,
    [store.todos, now]
  )

  const showPanel = expanded || store.settings.pinned

  return (
    <div className="flex h-full w-full flex-col items-center bg-transparent">
      {!showPanel ? (
        <MiniCapsule
          todos={store.todos}
          now={now}
          pomodoro={pomodoro}
          activeReminder={activeReminder}
          onExpandRequest={() => {
            clearHoverTimers()
            pointerEnteredPanelRef.current = true
            isPointerOverSurfaceRef.current = true
            expandedRef.current = true
            setIgnoreMouse(false)
            window.perchApi.focusWindow()
            setExpanded(true)
          }}
          onHoverEnter={handleCapsuleHoverEnter}
          onHoverLeave={handleCapsuleHoverLeave}
          onDragStateChange={handleDragStateChange}
          onReminderComplete={(id) => void handleReminderComplete(id)}
          onReminderSnooze={(id, mins) => void handleReminderSnooze(id, mins)}
          onReminderDismiss={(id, key) => void handleReminderDismiss(id, key)}
        />
      ) : (
        <div
          data-interactive-surface="true"
          onMouseEnter={handlePanelMouseEnter}
          onMouseLeave={handlePanelMouseLeave}
          className="perch-surface animate-perch-panel relative mt-2 flex h-[548px] w-[446px] flex-col overflow-hidden rounded-[22px]"
        >
          {/* 顶部 PixelPerch 线性图标导航栏 */}
          <TopNavBar
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            pinned={store.settings.pinned}
            onTogglePinned={() => void handleTogglePinned()}
            onCollapse={collapsePanel}
            overdueCount={overdueCount}
            pomodoroActive={pomodoro.status === 'running' || pomodoro.status === 'paused'}
            onDragStateChange={handleDragStateChange}
          />

          {/* 展开态下若命中到期提醒，在顶部插入不打断布局的紧凑提醒横幅 */}
          {activeReminder && (
            <div className="animate-perch-alert mx-3.5 mb-2 flex flex-col gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/[0.1] px-3 py-2">
              <div className="flex items-center gap-2">
                <Bell className="h-3.5 w-3.5 shrink-0 text-warn" />
                <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-ink">
                  {activeReminder.reminderLabel ? `${activeReminder.reminderLabel}：` : '到期提醒：'}
                  {activeReminder.title}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleReminderComplete(activeReminder.todoId)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-fg hover:brightness-110"
                >
                  <Check className="h-3 w-3 stroke-[2.5]" />
                  完成
                </button>
                <button
                  type="button"
                  onClick={() => void handleReminderSnooze(activeReminder.todoId, 15)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-ink/10 px-2 py-0.5 text-[11px] text-ink/85 hover:bg-ink/16"
                >
                  <Clock className="h-3 w-3" />
                  延后15分
                </button>
                <button
                  type="button"
                  onClick={() => void handleReminderSnooze(activeReminder.todoId, 60)}
                  className="cursor-pointer rounded-md bg-ink/10 px-2 py-0.5 text-[11px] text-ink/85 hover:bg-ink/16"
                >
                  延后1小时
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleReminderDismiss(activeReminder.todoId, activeReminder.reminderKey)
                  }
                  className="ml-auto cursor-pointer rounded-md px-1.5 py-0.5 text-[11px] text-ink/55 hover:text-ink"
                >
                  知道了
                </button>
              </div>
            </div>
          )}

          {/* 今日聚焦 & 全部待办视图共用胶囊快录框 */}
          {(activeTab === 'today' || activeTab === 'all') && (
            <QuickAddBar
              defaultMyDay={activeTab === 'today'}
              defaultReminderOffsets={store.settings.defaultReminderOffsets}
              existingTags={existingTags}
              now={now}
              inputRef={quickAddInputRef}
              onCreate={handleCreateTodo}
              onDraftStateChange={handleQuickAddDraftChange}
            />
          )}

          {/* 5 大核心视图 */}
          {activeTab === 'today' && (
            <TodoListView
              mode="today"
              todos={store.todos}
              defaultReminderOffsets={store.settings.defaultReminderOffsets}
              now={now}
              highlightedTodoId={highlightedTodoId}
              activePomodoroTaskId={pomodoro.boundTaskId}
              pomodoroRunning={pomodoro.status === 'running'}
              onToggleComplete={handleToggleComplete}
              onUpdateTodo={handleUpdateTodo}
              onDeleteTodo={handleDeleteTodo}
              onArchiveCompleted={handleArchiveCompleted}
              onStartPomodoroForTodo={handleStartPomodoroForTodo}
              onEditingStateChange={handleInlineEditingChange}
            />
          )}

          {activeTab === 'all' && (
            <TodoListView
              mode="all"
              todos={store.todos}
              defaultReminderOffsets={store.settings.defaultReminderOffsets}
              now={now}
              highlightedTodoId={highlightedTodoId}
              activePomodoroTaskId={pomodoro.boundTaskId}
              pomodoroRunning={pomodoro.status === 'running'}
              onToggleComplete={handleToggleComplete}
              onUpdateTodo={handleUpdateTodo}
              onDeleteTodo={handleDeleteTodo}
              onArchiveCompleted={handleArchiveCompleted}
              onStartPomodoroForTodo={handleStartPomodoroForTodo}
              onEditingStateChange={handleInlineEditingChange}
            />
          )}

          {activeTab === 'pomodoro' && (
            <PomodoroView
              pomodoro={pomodoro}
              todos={store.todos}
              sessions={store.focusSessions}
              settings={store.settings}
              now={now}
            />
          )}

          {activeTab === 'archive' && (
            <ArchiveView
              todos={store.todos}
              now={now}
              onRestoreTodo={handleRestoreTodo}
              onDeleteTodo={handleDeleteTodo}
              onClearArchived={handleClearArchived}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              settings={store.settings}
              wallpaperPalette={wallpaperPalette}
              dataDir={dataDir}
              onUpdateSettings={handleUpdateSettings}
              onRefreshWallpaperTheme={handleRefreshWallpaperTheme}
              onSetShortcut={handleSetShortcut}
              onResetPosition={handleResetPosition}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
              onOpenDataDir={handleOpenDataDir}
              onRecordingChange={(recording) => {
                isRecordingShortcutRef.current = recording
                if (recording) {
                  cancelAutoHideTimer()
                } else if (!isPointerOverSurfaceRef.current) {
                  scheduleAutoHideIfNeeded()
                }
              }}
            />
          )}

          {/* 轻量底部 Toast 提示 */}
          {toast && (
            <div className="perch-toast pointer-events-none absolute right-1/2 bottom-3 translate-x-1/2 rounded-full px-3.5 py-1 text-[11.5px] shadow-lg">
              {toast}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
