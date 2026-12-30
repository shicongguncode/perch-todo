export type Priority = 'high' | 'medium' | 'normal'
export type OpenTriggerMode = 'hover' | 'click'
export type PomodoroAlarmMode = 'once' | 'alarm'
export type SoundVolumeLevel = 'low' | 'medium' | 'high'
export type SoundPresetId = 'marimba' | 'singing-bowl' | 'felt-piano' | 'water-drop'

export interface SoundPresetMeta {
  id: SoundPresetId
  label: string
  description: string
}

export const SOUND_PRESETS: readonly SoundPresetMeta[] = [
  {
    id: 'marimba',
    label: '温润木琴',
    description: '玫瑰木中音软槌轻敲，清晰温暖最百搭'
  },
  {
    id: 'singing-bowl',
    label: '冥想颂钵',
    description: '暖低频铜钵自然共鸣，闭眼冥想最治愈'
  },
  {
    id: 'felt-piano',
    label: '毛毡电钢',
    description: '弱音毛毡和弦绵软舒展，戴耳机毫无棱角'
  },
  {
    id: 'water-drop',
    label: '空灵水滴',
    description: '圆润拇指琴与水滴轻响，短促轻盈不打扰'
  }
] as const
export type ThemeId =
  | 'wallpaper'
  | 'glass'
  | 'monochrome'
  | 'black'
  | 'graphite'
  | 'light'
  | 'ocean'
  | 'forest'
  | 'sunset'
  | 'rose'
  | 'violet'

export interface ThemePresetMeta {
  id: ThemeId
  label: string
  swatchBg: string
  swatchPill: string
  swatchDot: string
  isLight?: boolean
  isGlass?: boolean
  isDynamic?: boolean
}

export const THEME_PRESETS: readonly ThemePresetMeta[] = [
  {
    id: 'wallpaper',
    label: '壁纸',
    swatchBg: '#2A2A40',
    swatchPill: '#D7DBE6',
    swatchDot: '#8C92FF',
    isDynamic: true
  },
  {
    id: 'glass',
    label: '玻璃',
    swatchBg: 'linear-gradient(135deg, #434A5B, #2B303D)',
    swatchPill: '#DFE4EC',
    swatchDot: '#2BE4EA',
    isGlass: true
  },
  {
    id: 'monochrome',
    label: '黑白',
    swatchBg: '#2C2B2F',
    swatchPill: '#E4E4E7',
    swatchDot: '#E5E5EA'
  },
  {
    id: 'black',
    label: '黑色',
    swatchBg: '#121215',
    swatchPill: '#E4E7EE',
    swatchDot: '#2BE4EA'
  },
  {
    id: 'graphite',
    label: '石墨',
    swatchBg: '#34353B',
    swatchPill: '#DCE0E8',
    swatchDot: '#25D0E6'
  },
  {
    id: 'light',
    label: '浅色',
    swatchBg: '#D8D9DF',
    swatchPill: '#2D3139',
    swatchDot: '#14C3DA',
    isLight: true
  },
  {
    id: 'ocean',
    label: '海洋',
    swatchBg: '#20374D',
    swatchPill: '#D8E3EE',
    swatchDot: '#66CCFF'
  },
  {
    id: 'forest',
    label: '森林',
    swatchBg: '#243C2E',
    swatchPill: '#DCE7DF',
    swatchDot: '#83E3A2'
  },
  {
    id: 'sunset',
    label: '日落',
    swatchBg: '#462A26',
    swatchPill: '#EAE0DA',
    swatchDot: '#FFA56E'
  },
  {
    id: 'rose',
    label: '玫瑰',
    swatchBg: '#452739',
    swatchPill: '#EADDE5',
    swatchDot: '#FF98C8'
  },
  {
    id: 'violet',
    label: '紫罗兰',
    swatchBg: '#382E52',
    swatchPill: '#E2DDF0',
    swatchDot: '#BEA6FF'
  }
] as const

export interface WallpaperThemePalette {
  surfaceTop: string
  surfaceMid: string
  surfaceBottom: string
  capsuleTop: string
  capsuleBottom: string
  cardBg: string
  controlBg: string
  controlActiveBg: string
  popoverBg: string
  popoverInsetBg: string
  sliderThumbBorder: string
  accent: string
  swatchBg: string
  source: 'wallpaper' | 'fallback'
  updatedAt: string
}

export const HOVER_OPEN_DELAY_MIN_MS = 0
export const HOVER_OPEN_DELAY_MAX_MS = 1000
export const HOVER_OPEN_DELAY_STEP_MS = 50
export const HOVER_CLOSE_DELAY_MIN_MS = 100
export const HOVER_CLOSE_DELAY_MAX_MS = 2000
export const HOVER_CLOSE_DELAY_STEP_MS = 50

export const OPACITY_MIN = 0.3
export const OPACITY_MAX = 1
export const OPACITY_DEFAULT = 0.85

export const POMODORO_WORK_MIN_MINUTES = 1
export const POMODORO_WORK_MAX_MINUTES = 120
export const POMODORO_SHORT_BREAK_MIN_MINUTES = 1
export const POMODORO_SHORT_BREAK_MAX_MINUTES = 60
export const POMODORO_LONG_BREAK_MIN_MINUTES = 1
export const POMODORO_LONG_BREAK_MAX_MINUTES = 90
export const POMODORO_ALARM_REPEAT_INTERVAL_MS = 4200
export const POMODORO_ALARM_MAX_DURATION_MS = 60_000

export interface ReminderOffsetPreset {
  minutes: number
  label: string
  shortLabel: string
}

export const REMINDER_OFFSET_PRESETS: readonly ReminderOffsetPreset[] = [
  { minutes: 0, label: '截止时', shortLabel: '准时' },
  { minutes: 15, label: '截止前 15 分钟', shortLabel: '提前15分' },
  { minutes: 30, label: '截止前 30 分钟', shortLabel: '提前30分' },
  { minutes: 60, label: '截止前 1 小时', shortLabel: '提前1小时' },
  { minutes: 120, label: '截止前 2 小时', shortLabel: '提前2小时' },
  { minutes: 180, label: '截止前 3 小时', shortLabel: '提前3小时' },
  { minutes: 1440, label: '截止前 1 天', shortLabel: '提前1天' }
] as const

export interface TimePreset {
  label: string
  time: string // 'HH:mm'
}

export const TIME_PRESETS: readonly TimePreset[] = [
  { label: '上午', time: '09:00' },
  { label: '中午', time: '12:00' },
  { label: '下午', time: '15:00' },
  { label: '傍晚', time: '18:00' },
  { label: '晚上', time: '21:00' },
  { label: '深夜', time: '23:30' }
] as const

export interface TodoItem {
  id: string
  title: string
  priority: Priority
  tags: string[]
  isMyDay: boolean
  dueDate: string | null // 'YYYY-MM-DD'
  dueTime: string | null // 'HH:mm' (为空则按 settings.defaultDailyReminderTime 提醒)
  reminderOffsets: number[] // 相对截止时间的提前分钟数集合，[] 表示无相对提醒
  customReminders: string[] // 指定绝对提醒时刻集合，格式 'YYYY-MM-DDTHH:mm'
  snoozedUntil: string | null // ISO timestamp（单次延后提醒）
  remindedForKey: string | null // 兼容旧字段（记录最近一次已处理 key）
  remindedKeys: string[] // 多点幂等已触发/已跳过 key 集合
  completed: boolean
  completedAt: string | null
  archived: boolean
  archivedAt: string | null
  pomodoroCount: number // 跑满整轮才 +1
  focusSeconds: number // 满 60 秒即累计真实秒数
  createdAt: string
  updatedAt: string
}

export interface FocusSessionRecord {
  id: string
  taskId: string | null
  taskTitleSnapshot: string
  startedAt: string
  endedAt: string
  durationSeconds: number
  completedFullPomodoro: boolean
}

export interface AppSettings {
  globalShortcut: string // 默认 'Alt+Q'，'' 表示关闭全局快捷键
  openTriggerMode: OpenTriggerMode // 顶部胶囊展开方式：'hover' | 'click'，默认 'hover'
  autoHideOnMouseLeave: boolean // 未钉住时鼠标移出面板自动收起，默认 true
  hoverOpenDelayMs: number // 悬停后打开延迟（ms），0 ~ 1000，默认 150
  hoverCloseDelayMs: number // 离开后关闭延迟（ms），100 ~ 2000，默认 500
  autoLaunch: boolean // 默认 false
  theme: ThemeId // 界面主题，默认 'graphite'
  opacity: number // 0.30 ~ 1.0，仅作用于背景表面（不淡化文字与图标），默认 0.85
  opaqueWhenCollapsed: boolean // 收起为顶部迷你胶囊时保持纯色不透明，默认 false
  pinned: boolean // 是否处于桌面自由悬浮钉住模式
  capsuleTopX: number | null // 顶部边缘水平位置（支持左右拖动避让浏览器标签）
  freeFloatPos: { x: number; y: number } | null
  pomodoroWorkMinutes: number // 默认 25
  pomodoroShortBreakMinutes: number // 默认 5
  pomodoroLongBreakMinutes: number // 默认 15
  pomodoroLongBreakInterval: number // 默认 4
  defaultDailyReminderTime: string // 默认 '09:00'
  defaultReminderOffsets: number[] // 新建带截止日期任务的默认提醒提前量，默认 [15]
  reminderAdvanceMinutes: number // 旧版兼容字段（仅作迁移回退）
  soundEnabled: boolean // 默认 true
  soundPreset: SoundPresetId // 内置柔和提示音色预设，默认 'marimba'
  pomodoroAlarmMode: PomodoroAlarmMode // 'once' 轻柔单次 | 'alarm' 持续循环闹钟（适合闭眼冥想/离桌），默认 'once'
  soundVolume: SoundVolumeLevel // 'low' | 'medium' | 'high'，默认 'medium'
  systemNotificationEnabled: boolean // 默认 true
}

export interface StoreData {
  version: 1
  todos: TodoItem[]
  focusSessions: FocusSessionRecord[]
  settings: AppSettings
}

export interface CreateTodoInput {
  title: string
  priority?: Priority
  tags?: string[]
  isMyDay?: boolean
  dueDate?: string | null
  dueTime?: string | null
  reminderOffsets?: number[]
  customReminders?: string[]
}

export interface UpdateTodoInput {
  title?: string
  priority?: Priority
  tags?: string[]
  isMyDay?: boolean
  dueDate?: string | null
  dueTime?: string | null
  reminderOffsets?: number[]
  customReminders?: string[]
  completed?: boolean
  archived?: boolean
}

export interface RecordFocusSessionInput {
  taskId: string | null
  taskTitleSnapshot: string
  startedAt: string
  endedAt: string
  elapsedSeconds: number
  isNaturalCompletion: boolean
}

export interface ReminderAlertPayload {
  todoId: string
  title: string
  priority: Priority
  dueDate: string | null
  dueTime: string | null
  reminderKey: string
  reminderLabel: string
  triggeredAt: string
}

export interface DailyFocusBucket {
  date: string // 'YYYY-MM-DD'
  label: string // e.g. '12/30'
  shortDay: string // '一'..'日'
  totalSeconds: number
  totalMinutes: number
  pomodoros: number
}

export interface FocusStatsSummary {
  todayPomodoros: number
  todaySeconds: number
  todayMinutes: number
  weekPomodoros: number
  weekSeconds: number
  weekMinutes: number
  last7Days: DailyFocusBucket[]
}

export interface WindowCommandEvent {
  type:
    | 'toggle-expand'
    | 'expand'
    | 'collapse'
    | 'focus-todo'
    | 'window-blurred'
    | 'cursor-left-window'
  todoId?: string
  source?: 'shortcut' | 'tray' | 'notification' | 'system'
}

export interface ShortcutUpdateResult {
  ok: boolean
  shortcut: string
  error?: string
}

export interface BackupActionResult {
  ok: boolean
  canceled?: boolean
  filePath?: string
  error?: string
  data?: StoreData
}

export const DEFAULT_SETTINGS: AppSettings = {
  globalShortcut: 'Alt+Q',
  openTriggerMode: 'hover',
  autoHideOnMouseLeave: true,
  hoverOpenDelayMs: 150,
  hoverCloseDelayMs: 500,
  autoLaunch: false,
  theme: 'graphite',
  opacity: OPACITY_DEFAULT,
  opaqueWhenCollapsed: false,
  pinned: false,
  capsuleTopX: null,
  freeFloatPos: null,
  pomodoroWorkMinutes: 25,
  pomodoroShortBreakMinutes: 5,
  pomodoroLongBreakMinutes: 15,
  pomodoroLongBreakInterval: 4,
  defaultDailyReminderTime: '09:00',
  defaultReminderOffsets: [15],
  reminderAdvanceMinutes: 15,
  soundEnabled: true,
  soundPreset: 'marimba',
  pomodoroAlarmMode: 'once',
  soundVolume: 'medium',
  systemNotificationEnabled: true
}

export function createDefaultStoreData(): StoreData {
  return {
    version: 1,
    todos: [],
    focusSessions: [],
    settings: { ...DEFAULT_SETTINGS, defaultReminderOffsets: [...DEFAULT_SETTINGS.defaultReminderOffsets] }
  }
}
