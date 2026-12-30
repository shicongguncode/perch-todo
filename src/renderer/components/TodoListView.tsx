import React, { useEffect, useMemo, useState } from 'react'
import clsx from 'clsx'
import {
  Archive,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Pencil,
  Play,
  Sun,
  Trash2,
  X
} from 'lucide-react'
import {
  formatDueBadge,
  formatDurationShort,
  formatTodoReminderSummary,
  isTodoDueToday,
  isTodoInTodayFocus,
  isTodoOverdue,
  resolveDateForSelectedTime,
  sortActiveTodos
} from '@shared/domain'
import type { Priority, TodoItem, UpdateTodoInput } from '@shared/types'
import { ReminderPicker } from './ReminderPicker'
import { TimePicker } from './TimePicker'

interface TodoListViewProps {
  mode: 'today' | 'all'
  todos: TodoItem[]
  defaultReminderOffsets: number[]
  now: Date
  highlightedTodoId: string | null
  activePomodoroTaskId: string | null
  pomodoroRunning: boolean
  onToggleComplete: (id: string) => Promise<void>
  onUpdateTodo: (id: string, patch: UpdateTodoInput) => Promise<void>
  onDeleteTodo: (id: string) => Promise<void>
  onArchiveCompleted: (ids?: string[]) => Promise<void>
  onStartPomodoroForTodo: (todoId: string) => Promise<void>
  onEditingStateChange?: (editing: boolean) => void
}

const PRIORITY_BORDER: Record<Priority, string> = {
  high: 'border-[#F43F5E] hover:bg-[#F43F5E]/15',
  medium: 'border-[#F59E0B] hover:bg-[#F59E0B]/15',
  normal: 'border-ink/32 hover:border-ink/60 hover:bg-ink/8'
}

export const TodoListView: React.FC<TodoListViewProps> = ({
  mode,
  todos,
  defaultReminderOffsets,
  now,
  highlightedTodoId,
  activePomodoroTaskId,
  pomodoroRunning,
  onToggleComplete,
  onUpdateTodo,
  onDeleteTodo,
  onArchiveCompleted,
  onStartPomodoroForTodo,
  onEditingStateChange
}) => {
  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  const [completedOpen, setCompletedOpen] = useState(false)
  const [completingIds, setCompletingIds] = useState<Set<string>>(() => new Set())
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDueDate, setEditDueDate] = useState('')
  const [editDueTime, setEditDueTime] = useState('')
  const [editReminderOffsets, setEditReminderOffsets] = useState<number[]>([])
  const [editCustomReminders, setEditCustomReminders] = useState<string[]>([])
  const [editPriority, setEditPriority] = useState<Priority>('normal')
  const [editTagsText, setEditTagsText] = useState('')

  useEffect(() => {
    onEditingStateChange?.(editingId !== null)
  }, [editingId, onEditingStateChange])

  useEffect(() => {
    return () => {
      onEditingStateChange?.(false)
    }
  }, [onEditingStateChange])

  const unarchived = useMemo(() => todos.filter((t) => !t.archived), [todos])

  const allTags = useMemo(() => {
    const tagSet = new Set<string>()
    for (const todo of unarchived) {
      for (const tag of todo.tags) tagSet.add(tag)
    }
    return Array.from(tagSet).sort((a, b) => a.localeCompare(b, 'zh-CN'))
  }, [unarchived])

  const scopedTodos = useMemo(() => {
    if (mode === 'today') {
      return unarchived.filter((t) => isTodoInTodayFocus(t, now))
    }
    if (selectedTag) {
      return unarchived.filter((t) => t.tags.includes(selectedTag))
    }
    return unarchived
  }, [mode, unarchived, now, selectedTag])

  const activeTodos = useMemo(
    () => sortActiveTodos(scopedTodos.filter((t) => !t.completed), now),
    [scopedTodos, now]
  )

  const completedTodos = useMemo(
    () =>
      scopedTodos
        .filter((t) => t.completed)
        .sort((a, b) => (b.completedAt || b.updatedAt).localeCompare(a.completedAt || a.updatedAt)),
    [scopedTodos]
  )

  const beginEdit = (todo: TodoItem) => {
    setEditingId(todo.id)
    setEditTitle(todo.title)
    setEditDueDate(todo.dueDate || '')
    setEditDueTime(todo.dueTime || '')
    setEditReminderOffsets([...todo.reminderOffsets])
    setEditCustomReminders([...todo.customReminders])
    setEditPriority(todo.priority)
    setEditTagsText(todo.tags.join(' '))
  }

  const cancelEdit = () => {
    setEditingId(null)
  }

  const saveEdit = async (todoId: string) => {
    const trimmed = editTitle.trim()
    if (!trimmed) return
    const tags = editTagsText
      .split(/[\s,，#]+/)
      .map((t) => t.trim())
      .filter(Boolean)

    await onUpdateTodo(todoId, {
      title: trimmed,
      dueDate: editDueDate || null,
      dueTime: editDueDate && editDueTime ? editDueTime : null,
      reminderOffsets: editDueDate ? editReminderOffsets : [],
      customReminders: editCustomReminders,
      priority: editPriority,
      tags
    })
    setEditingId(null)
  }

  const handleCheckActive = (todoId: string) => {
    if (completingIds.has(todoId)) return
    setCompletingIds((prev) => new Set(prev).add(todoId))
    window.setTimeout(() => {
      void onToggleComplete(todoId).finally(() => {
        setCompletingIds((prev) => {
          const next = new Set(prev)
          next.delete(todoId)
          return next
        })
      })
    }, 270)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* 全部待办页：#标签 水平胶囊过滤栏 */}
      {mode === 'all' && allTags.length > 0 && (
        <div className="perch-scroll mx-3.5 mb-2 flex shrink-0 items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setSelectedTag(null)}
            className={clsx(
              'shrink-0 cursor-pointer rounded-full px-2.5 py-0.5 text-[11.5px] transition',
              selectedTag === null
                ? 'bg-accent/20 font-medium text-accent-text'
                : 'bg-ink/[0.06] text-ink/60 hover:bg-ink/10 hover:text-ink/90'
            )}
          >
            #全部
          </button>
          {allTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setSelectedTag(selectedTag === tag ? null : tag)}
              className={clsx(
                'shrink-0 cursor-pointer rounded-full px-2.5 py-0.5 text-[11.5px] transition',
                selectedTag === tag
                  ? 'bg-accent/20 font-medium text-accent-text'
                  : 'bg-ink/[0.06] text-ink/60 hover:bg-ink/10 hover:text-ink/90'
              )}
            >
              #{tag}
            </button>
          ))}
        </div>
      )}

      {/* 主任务列表区域 */}
      <div className="perch-scroll flex-1 overflow-y-auto px-3 pb-3">
        {activeTodos.length === 0 && completedTodos.length === 0 ? (
          <div className="flex h-[240px] flex-col items-center justify-center text-center">
            <p className="text-[13.5px] text-ink/40">没有待办</p>
            <p className="mt-1 text-[11.5px] text-ink/28">
              {mode === 'today'
                ? '逾期、今日到期或标星今日聚焦的任务会自动汇总在这里'
                : '在上方胶囊输入框敲回车即可快速添加'}
            </p>
          </div>
        ) : (
          <>
            {activeTodos.length === 0 && completedTodos.length > 0 && (
              <div className="py-7 text-center text-[12.5px] text-ink/42">
                当前待办已全部清空
              </div>
            )}

            <ul className="space-y-1">
              {activeTodos.map((todo) => {
                const overdue = isTodoOverdue(todo, now)
                const dueToday = isTodoDueToday(todo, now)
                const dueLabel = formatDueBadge(todo.dueDate, todo.dueTime, now)
                const reminderSummary = formatTodoReminderSummary(todo, now)
                const isCompleting = completingIds.has(todo.id)
                const isFocusingThis = activePomodoroTaskId === todo.id && pomodoroRunning
                const isHighlighted = highlightedTodoId === todo.id

                if (editingId === todo.id) {
                  return (
                    <li
                      key={todo.id}
                      className="perch-card rounded-xl p-2.5 text-[12px]"
                    >
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void saveEdit(todo.id)
                          if (e.key === 'Escape') cancelEdit()
                        }}
                        autoFocus
                        className="w-full rounded-lg bg-ink/[0.07] px-2.5 py-1.5 text-[13px] text-ink outline-none focus:ring-1 focus:ring-accent/60"
                      />
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <label className="inline-flex items-center gap-1 rounded-md bg-ink/[0.06] px-1.5 py-0.5 text-[11px] text-ink/70">
                          <Calendar className="h-3 w-3 text-ink/45" />
                          <input
                            type="date"
                            value={editDueDate}
                            onChange={(e) => {
                              const nextDate = e.target.value
                              const hadDate = Boolean(editDueDate)
                              setEditDueDate(nextDate)
                              if (!nextDate) {
                                setEditDueTime('')
                              } else if (!hadDate && editReminderOffsets.length === 0) {
                                setEditReminderOffsets([...defaultReminderOffsets])
                              }
                            }}
                            className="w-[94px] bg-transparent outline-none"
                          />
                        </label>
                        <TimePicker
                          value={editDueTime}
                          now={now}
                          allowClear
                          showTomorrowRolloverHint={!editDueDate}
                          variant="chip"
                          onChange={(nextTime) => {
                            setEditDueTime(nextTime)
                            if (nextTime && !editDueDate) {
                              const resolved = resolveDateForSelectedTime(editDueDate, nextTime, now)
                              if (resolved.dueDate) {
                                setEditDueDate(resolved.dueDate)
                                if (editReminderOffsets.length === 0) {
                                  setEditReminderOffsets([...defaultReminderOffsets])
                                }
                              }
                            }
                          }}
                        />
                        <ReminderPicker
                          hasDueDate={Boolean(editDueDate)}
                          dueDate={editDueDate || null}
                          reminderOffsets={editReminderOffsets}
                          customReminders={editCustomReminders}
                          now={now}
                          variant="chip"
                          onChange={(nextOffsets, nextCustoms) => {
                            setEditReminderOffsets(nextOffsets)
                            setEditCustomReminders(nextCustoms)
                          }}
                        />
                        <select
                          value={editPriority}
                          onChange={(e) => setEditPriority(e.target.value as Priority)}
                          className="rounded-md bg-control px-1.5 py-0.5 text-[11px] text-ink/85 outline-none"
                        >
                          <option value="normal" style={{ backgroundColor: 'var(--perch-select-option-bg)' }}>
                            普通优先级
                          </option>
                          <option value="medium" style={{ backgroundColor: 'var(--perch-select-option-bg)' }}>
                            中优先级
                          </option>
                          <option value="high" style={{ backgroundColor: 'var(--perch-select-option-bg)' }}>
                            高优先级
                          </option>
                        </select>
                      </div>
                      <div className="mt-2 flex items-center gap-1.5">
                        <input
                          type="text"
                          value={editTagsText}
                          onChange={(e) => setEditTagsText(e.target.value)}
                          placeholder="标签（空格分隔，如：工作 紧急）"
                          className="flex-1 rounded-md bg-ink/[0.06] px-2 py-1 text-[11.5px] text-ink/85 placeholder-ink/35 outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void saveEdit(todo.id)}
                          className="cursor-pointer rounded-md bg-accent px-2.5 py-1 text-[11.5px] font-medium text-accent-fg hover:brightness-110"
                        >
                          保存
                        </button>
                        <button
                          type="button"
                          onClick={cancelEdit}
                          className="cursor-pointer rounded-md bg-ink/8 p-1 text-ink/60 hover:bg-ink/14 hover:text-ink"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  )
                }

                return (
                  <li
                    key={todo.id}
                    className={clsx(
                      'group relative flex items-start gap-2.5 rounded-xl px-2.5 py-2 transition-all duration-150',
                      isCompleting && 'animate-perch-completing',
                      isHighlighted
                        ? 'bg-accent/12 ring-1 ring-accent/45'
                        : isFocusingThis
                          ? 'bg-accent/[0.08] ring-1 ring-accent/25'
                          : 'hover:bg-ink/[0.05]'
                    )}
                  >
                    {/* 优先级色框复选框 */}
                    <button
                      type="button"
                      onClick={() => handleCheckActive(todo.id)}
                      title="标记完成"
                      className={clsx(
                        'mt-0.5 flex h-[17px] w-[17px] shrink-0 cursor-pointer items-center justify-center rounded-[5px] border-[1.6px] transition-all',
                        isCompleting
                          ? 'border-accent bg-accent text-accent-fg'
                          : PRIORITY_BORDER[todo.priority]
                      )}
                    >
                      {isCompleting && <Check className="h-3 w-3 stroke-[2.8]" />}
                    </button>

                    {/* 任务主体内容 */}
                    <div
                      className="min-w-0 flex-1 cursor-default"
                      onDoubleClick={() => beginEdit(todo)}
                    >
                      <div className="flex items-center gap-1.5">
                        <span
                          className={clsx(
                            'truncate text-[13.5px] leading-snug text-ink/92 transition-all',
                            isCompleting && 'text-ink/45 line-through'
                          )}
                        >
                          {todo.title}
                        </span>
                        {isFocusingThis && (
                          <span className="shrink-0 rounded-full bg-accent/20 px-1.5 py-0.2 text-[10px] font-medium text-accent-text">
                            专注中
                          </span>
                        )}
                      </div>

                      {/* 元数据微徽章行 */}
                      {(dueLabel ||
                        reminderSummary.count > 0 ||
                        todo.tags.length > 0 ||
                        todo.pomodoroCount > 0 ||
                        todo.focusSeconds >= 60) && (
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {dueLabel && (
                            <span
                              className={clsx(
                                'inline-flex items-center gap-1 rounded-md px-1.5 py-0.2 text-[10.5px] font-medium',
                                overdue
                                  ? 'bg-[#F43F5E]/15 text-danger'
                                  : dueToday
                                    ? 'bg-accent/15 text-accent-text'
                                    : 'bg-ink/[0.06] text-ink/55'
                              )}
                            >
                              <Clock className="h-2.5 w-2.5" />
                              {overdue ? `已逾期 · ${dueLabel}` : dueLabel}
                            </span>
                          )}

                          {reminderSummary.count > 0 && (
                            <ReminderPicker
                              hasDueDate={Boolean(todo.dueDate)}
                              dueDate={todo.dueDate}
                              reminderOffsets={todo.reminderOffsets}
                              customReminders={todo.customReminders}
                              now={now}
                              variant="badge"
                              onChange={(nextOffsets, nextCustoms) => {
                                void onUpdateTodo(todo.id, {
                                  reminderOffsets: nextOffsets,
                                  customReminders: nextCustoms
                                })
                              }}
                            />
                          )}

                          {todo.tags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-md bg-ink/[0.06] px-1.5 py-0.2 text-[10.5px] text-ink/55"
                            >
                              #{tag}
                            </span>
                          ))}

                          {(todo.pomodoroCount > 0 || todo.focusSeconds >= 60) && (
                            <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-500/12 px-1.5 py-0.2 text-[10.5px] text-warn">
                              {todo.pomodoroCount > 0 ? `🍅${todo.pomodoroCount}` : '⏱'}
                              {todo.focusSeconds >= 60 && (
                                <span className="ml-0.5 opacity-85">
                                  · {formatDurationShort(todo.focusSeconds)}
                                </span>
                              )}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* 悬停浮现操作组 */}
                    <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                      <ReminderPicker
                        hasDueDate={Boolean(todo.dueDate)}
                        dueDate={todo.dueDate}
                        reminderOffsets={todo.reminderOffsets}
                        customReminders={todo.customReminders}
                        now={now}
                        variant="icon"
                        onChange={(nextOffsets, nextCustoms) => {
                          void onUpdateTodo(todo.id, {
                            reminderOffsets: nextOffsets,
                            customReminders: nextCustoms
                          })
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => void onStartPomodoroForTodo(todo.id)}
                        title="绑定此任务开启番茄专注"
                        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-accent-text transition hover:bg-accent/18"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onUpdateTodo(todo.id, { isMyDay: !todo.isMyDay })}
                        title={todo.isMyDay ? '移出今日聚焦' : '加入今日聚焦'}
                        className={clsx(
                          'flex h-6 w-6 cursor-pointer items-center justify-center rounded-md transition hover:bg-ink/10',
                          todo.isMyDay ? 'text-warn' : 'text-ink/45 hover:text-ink/85'
                        )}
                      >
                        <Sun className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => beginEdit(todo)}
                        title="编辑待办"
                        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-ink/45 transition hover:bg-ink/10 hover:text-ink/85"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteTodo(todo.id)}
                        title="删除待办"
                        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-ink/40 transition hover:bg-[#F43F5E]/15 hover:text-danger"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>

            {/* 底部已完成折叠区（防误触反悔 + 一键归档） */}
            {completedTodos.length > 0 && (
              <div className="mt-3 border-t border-ink/[0.06] pt-2">
                <div className="flex items-center justify-between px-1.5">
                  <button
                    type="button"
                    onClick={() => setCompletedOpen((prev) => !prev)}
                    className="inline-flex cursor-pointer items-center gap-1 text-[11.5px] font-medium text-ink/50 transition hover:text-ink/80"
                  >
                    {completedOpen ? (
                      <ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" />
                    )}
                    已完成 ({completedTodos.length})
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      void onArchiveCompleted(completedTodos.map((item) => item.id))
                    }
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-ink/[0.06] px-2 py-0.5 text-[11px] text-accent-text transition hover:bg-accent/18"
                  >
                    <Archive className="h-3 w-3" />
                    一键归档已完成
                  </button>
                </div>

                {completedOpen && (
                  <ul className="mt-1.5 space-y-1">
                    {completedTodos.map((todo) => (
                      <li
                        key={todo.id}
                        className="group flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 transition hover:bg-ink/[0.04]"
                      >
                        <button
                          type="button"
                          onClick={() => void onToggleComplete(todo.id)}
                          title="撤销完成，恢复为未完成"
                          className="flex h-[16px] w-[16px] shrink-0 cursor-pointer items-center justify-center rounded-[5px] bg-accent/25 text-accent-text transition hover:bg-accent/40"
                        >
                          <Check className="h-3 w-3 stroke-[2.6]" />
                        </button>
                        <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink/42 line-through">
                          {todo.title}
                        </span>
                        {(todo.pomodoroCount > 0 || todo.focusSeconds >= 60) && (
                          <span className="shrink-0 text-[10.5px] text-ink/38">
                            {todo.pomodoroCount > 0 ? `🍅${todo.pomodoroCount} · ` : ''}
                            {formatDurationShort(todo.focusSeconds)}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => void onDeleteTodo(todo.id)}
                          title="删除"
                          className="flex h-5 w-5 cursor-pointer items-center justify-center rounded text-ink/32 opacity-0 transition group-hover:opacity-100 hover:text-danger"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
