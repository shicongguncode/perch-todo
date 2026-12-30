import type { PomodoroAlarmMode, SoundPresetId, SoundVolumeLevel } from '@shared/types'

interface AudioEngine {
  ctx: AudioContext
  masterInput: BiquadFilterNode
}

interface ActivePreviewHandle {
  ctx: AudioContext
  gainNode: GainNode
  oscillators: OscillatorNode[]
}

let sharedEngine: AudioEngine | null = null
let lastAudioCtxCtor: unknown = null
let activePreview: ActivePreviewHandle | null = null

/**
 * 对数响度重标定：
 * - low: 约 -9.4 dB（深夜/戴耳机极轻柔，彻底告别低档仍刺耳）
 * - medium: 0 dB 舒适桌面基准
 * - high: +4.9 dB（离桌清晰可闻，配合主总线软限幅绝不削波破音）
 */
const VOLUME_SCALE: Record<SoundVolumeLevel, number> = {
  low: 0.34,
  medium: 1.0,
  high: 1.75
}

const PREVIEW_FADEOUT_SECONDS = 0.035

function getVolumeScale(volume: SoundVolumeLevel = 'medium'): number {
  return VOLUME_SCALE[volume] ?? VOLUME_SCALE.medium
}

function getAudioEngine(): AudioEngine | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return null

    if (
      !sharedEngine ||
      sharedEngine.ctx.state === 'closed' ||
      lastAudioCtxCtor !== AudioCtx
    ) {
      const ctx = new AudioCtx()
      // 主总线温暖滤波（平缓滚降 2.2kHz 以上毛刺频段）+ 软拐点压缩限幅器（防止多音叠加破音）
      const warmthFilter = ctx.createBiquadFilter()
      warmthFilter.type = 'lowpass'
      warmthFilter.frequency.setValueAtTime(2200, ctx.currentTime)
      warmthFilter.Q.setValueAtTime(0.5, ctx.currentTime)

      const limiter = ctx.createDynamicsCompressor()
      limiter.threshold.setValueAtTime(-8, ctx.currentTime)
      limiter.knee.setValueAtTime(10, ctx.currentTime)
      limiter.ratio.setValueAtTime(8, ctx.currentTime)
      limiter.attack.setValueAtTime(0.003, ctx.currentTime)
      limiter.release.setValueAtTime(0.18, ctx.currentTime)

      warmthFilter.connect(limiter)
      limiter.connect(ctx.destination)

      sharedEngine = { ctx, masterInput: warmthFilter }
      lastAudioCtxCtor = AudioCtx
    }

    if (sharedEngine.ctx.state === 'suspended') {
      void sharedEngine.ctx.resume()
    }
    return sharedEngine
  } catch {
    return null
  }
}

interface PhraseSession {
  ctx: AudioContext
  phraseGain: GainNode
  oscillators: OscillatorNode[]
}

function createPhraseSession(
  engine: AudioEngine,
  volume: SoundVolumeLevel,
  intensityScale = 1
): PhraseSession {
  const { ctx, masterInput } = engine
  const clampedIntensity = Math.min(1.25, Math.max(0.1, intensityScale))
  const phraseGain = ctx.createGain()
  phraseGain.gain.setValueAtTime(getVolumeScale(volume) * clampedIntensity, ctx.currentTime)
  phraseGain.connect(masterInput)
  return {
    ctx,
    phraseGain,
    oscillators: []
  }
}

/**
 * 35ms 平滑淡出并停止当前正在播放的设置页试听音，避免连点切换时多段声音叠加刺耳
 */
export function stopActivePreview(): void {
  if (!activePreview) return
  try {
    const { ctx, gainNode, oscillators } = activePreview
    const now = ctx.currentTime
    const currentVal = Math.max(0.0001, gainNode.gain.value)
    gainNode.gain.cancelScheduledValues(now)
    gainNode.gain.setValueAtTime(currentVal, now)
    gainNode.gain.linearRampToValueAtTime(0.0001, now + PREVIEW_FADEOUT_SECONDS)
    for (const osc of oscillators) {
      try {
        osc.stop(now + PREVIEW_FADEOUT_SECONDS + 0.01)
      } catch {
        // oscillator may have already ended
      }
    }
  } catch {
    // ignore audio teardown errors
  } finally {
    activePreview = null
  }
}

/**
 * 1. 温润木琴（Warm Rosewood Marimba）
 * 基频中音区 + 4 倍频玫瑰木拱形特征泛音在 45ms 内极速消退 + 软胶槌动态低通滤波扫频
 */
function scheduleMarimbaNote(
  session: PhraseSession,
  frequency: number,
  startOffset: number,
  duration: number,
  peakGain: number,
  softMallet = false
): void {
  const { ctx, phraseGain, oscillators } = session
  const now = ctx.currentTime + startOffset
  const attack = softMallet ? 0.016 : 0.009

  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.Q.setValueAtTime(0.7, now)
  filter.frequency.setValueAtTime(Math.min(1850, frequency * 4.4), now)
  filter.frequency.exponentialRampToValueAtTime(Math.max(360, frequency * 1.55), now + 0.095)
  filter.connect(phraseGain)

  // 基频木腔共鸣
  const oscBody = ctx.createOscillator()
  const bodyGain = ctx.createGain()
  oscBody.type = 'sine'
  oscBody.frequency.setValueAtTime(frequency, now)
  bodyGain.gain.setValueAtTime(0.0001, now)
  bodyGain.gain.linearRampToValueAtTime(peakGain, now + attack)
  bodyGain.gain.exponentialRampToValueAtTime(peakGain * 0.32, now + duration * 0.35)
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
  oscBody.connect(bodyGain)
  bodyGain.connect(filter)

  // 二倍暖木谐波（110ms 内消退，增加木质饱满度）
  const oscWarm = ctx.createOscillator()
  const warmGain = ctx.createGain()
  const warmDur = Math.min(0.14, duration * 0.32)
  oscWarm.type = 'sine'
  oscWarm.frequency.setValueAtTime(frequency * 2, now)
  warmGain.gain.setValueAtTime(0.0001, now)
  warmGain.gain.linearRampToValueAtTime(peakGain * 0.11, now + 0.006)
  warmGain.gain.exponentialRampToValueAtTime(0.0001, now + warmDur)
  oscWarm.connect(warmGain)
  warmGain.connect(filter)

  // 四倍频马林巴敲击瞬态（仅前 45ms 轻点木槌触感，绝不拖尾刺耳）
  const oscTap = ctx.createOscillator()
  const tapGain = ctx.createGain()
  const tapDur = softMallet ? 0.055 : 0.042
  oscTap.type = 'sine'
  oscTap.frequency.setValueAtTime(Math.min(2100, frequency * 3.98), now)
  tapGain.gain.setValueAtTime(0.0001, now)
  tapGain.gain.linearRampToValueAtTime(peakGain * (softMallet ? 0.055 : 0.085), now + 0.004)
  tapGain.gain.exponentialRampToValueAtTime(0.0001, now + tapDur)
  oscTap.connect(tapGain)
  tapGain.connect(filter)

  oscBody.start(now)
  oscWarm.start(now)
  oscTap.start(now)
  oscBody.stop(now + duration + 0.03)
  oscWarm.stop(now + warmDur + 0.02)
  oscTap.stop(now + tapDur + 0.02)
  oscillators.push(oscBody, oscWarm, oscTap)
}

/**
 * 2. 冥想颂钵（Tibetan Singing Bowl）
 * A3~A4 暖低频 + 1.6Hz 双基频自然呼吸拍频 + 2.71 倍非整数铜钵泛音独立慢衰 + 毛毡棒柔缓起音
 */
function scheduleSingingBowlNote(
  session: PhraseSession,
  frequency: number,
  startOffset: number,
  duration: number,
  peakGain: number
): void {
  const { ctx, phraseGain, oscillators } = session
  const now = ctx.currentTime + startOffset

  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.Q.setValueAtTime(0.6, now)
  filter.frequency.setValueAtTime(1120, now)
  filter.frequency.exponentialRampToValueAtTime(580, now + Math.min(0.85, duration * 0.5))
  filter.connect(phraseGain)

  // 主基频
  const oscFundA = ctx.createOscillator()
  const gainA = ctx.createGain()
  oscFundA.type = 'sine'
  oscFundA.frequency.setValueAtTime(frequency, now)
  gainA.gain.setValueAtTime(0.0001, now)
  gainA.gain.linearRampToValueAtTime(peakGain * 0.64, now + 0.038)
  gainA.gain.exponentialRampToValueAtTime(peakGain * 0.3, now + duration * 0.45)
  gainA.gain.exponentialRampToValueAtTime(0.0001, now + duration)
  oscFundA.connect(gainA)
  gainA.connect(filter)

  // 微失谐副基频（营造真实手作颂钵约 1.6Hz 的温润呼吸波动）
  const oscFundB = ctx.createOscillator()
  const gainB = ctx.createGain()
  oscFundB.type = 'sine'
  oscFundB.frequency.setValueAtTime(frequency + 1.6, now)
  gainB.gain.setValueAtTime(0.0001, now)
  gainB.gain.linearRampToValueAtTime(peakGain * 0.36, now + 0.045)
  gainB.gain.exponentialRampToValueAtTime(peakGain * 0.17, now + duration * 0.45)
  gainB.gain.exponentialRampToValueAtTime(0.0001, now + duration)
  oscFundB.connect(gainB)
  gainB.connect(filter)

  // 颂钵第一特征泛音（2.71 倍频，比基频提前消散，保留钵体通透感而不尖锐）
  const oscRim = ctx.createOscillator()
  const gainRim = ctx.createGain()
  const rimDur = duration * 0.48
  oscRim.type = 'sine'
  oscRim.frequency.setValueAtTime(frequency * 2.71, now)
  gainRim.gain.setValueAtTime(0.0001, now)
  gainRim.gain.linearRampToValueAtTime(peakGain * 0.075, now + 0.03)
  gainRim.gain.exponentialRampToValueAtTime(0.0001, now + rimDur)
  oscRim.connect(gainRim)
  gainRim.connect(filter)

  oscFundA.start(now)
  oscFundB.start(now)
  oscRim.start(now)
  oscFundA.stop(now + duration + 0.04)
  oscFundB.stop(now + duration + 0.04)
  oscRim.stop(now + rimDur + 0.03)
  oscillators.push(oscFundA, oscFundB, oscRim)
}

/**
 * 3. 毛毡电钢（Warm Felt Piano / Rhodes）
 * 厚羊毛毡弱音起音 + 微合唱温润厚度 + 极轻电钢音叉泛音快衰
 */
function scheduleFeltPianoNote(
  session: PhraseSession,
  frequency: number,
  startOffset: number,
  duration: number,
  peakGain: number
): void {
  const { ctx, phraseGain, oscillators } = session
  const now = ctx.currentTime + startOffset

  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.Q.setValueAtTime(0.55, now)
  filter.frequency.setValueAtTime(1220, now)
  filter.frequency.exponentialRampToValueAtTime(540, now + Math.min(0.55, duration * 0.5))
  filter.connect(phraseGain)

  // 圆润正弦主音
  const oscSine = ctx.createOscillator()
  const sineGain = ctx.createGain()
  oscSine.type = 'sine'
  oscSine.frequency.setValueAtTime(frequency, now)
  sineGain.gain.setValueAtTime(0.0001, now)
  sineGain.gain.linearRampToValueAtTime(peakGain * 0.72, now + 0.024)
  sineGain.gain.exponentialRampToValueAtTime(peakGain * 0.28, now + duration * 0.4)
  sineGain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
  oscSine.connect(sineGain)
  sineGain.connect(filter)

  // 微失谐三角波琴弦木质底色（经 540~1220Hz 毛毡低通滤波后温暖绵密）
  const oscFelt = ctx.createOscillator()
  const feltGain = ctx.createGain()
  oscFelt.type = 'triangle'
  oscFelt.frequency.setValueAtTime(frequency * 1.0016, now)
  feltGain.gain.setValueAtTime(0.0001, now)
  feltGain.gain.linearRampToValueAtTime(peakGain * 0.24, now + 0.028)
  feltGain.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.85)
  oscFelt.connect(feltGain)
  feltGain.connect(filter)

  // 轻柔 Rhodes 音叉泛音（150ms 内快速收敛）
  const oscTine = ctx.createOscillator()
  const tineGain = ctx.createGain()
  const tineDur = Math.min(0.16, duration * 0.28)
  oscTine.type = 'sine'
  oscTine.frequency.setValueAtTime(frequency * 2, now)
  tineGain.gain.setValueAtTime(0.0001, now)
  tineGain.gain.linearRampToValueAtTime(peakGain * 0.06, now + 0.012)
  tineGain.gain.exponentialRampToValueAtTime(0.0001, now + tineDur)
  oscTine.connect(tineGain)
  tineGain.connect(filter)

  oscSine.start(now)
  oscFelt.start(now)
  oscTine.start(now)
  oscSine.stop(now + duration + 0.03)
  oscFelt.stop(now + duration * 0.85 + 0.03)
  oscTine.stop(now + tineDur + 0.02)
  oscillators.push(oscSine, oscFelt, oscTine)
}

/**
 * 4. 空灵水滴（Soft Water Drop / Kalimba Pluck）
 * 自然水滴微上扬频率包络（24ms）+ 拇指琴弹片瞬态轻响 + 干净短余韵
 */
function scheduleWaterDropNote(
  session: PhraseSession,
  frequency: number,
  startOffset: number,
  duration: number,
  peakGain: number
): void {
  const { ctx, phraseGain, oscillators } = session
  const now = ctx.currentTime + startOffset

  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.Q.setValueAtTime(0.75, now)
  filter.frequency.setValueAtTime(1420, now)
  filter.frequency.exponentialRampToValueAtTime(680, now + Math.min(0.18, duration * 0.5))
  filter.connect(phraseGain)

  // 圆润水滴主音（轻微向上频率收敛，干净灵动而不夸张）
  const oscDrop = ctx.createOscillator()
  const dropGain = ctx.createGain()
  oscDrop.type = 'sine'
  oscDrop.frequency.setValueAtTime(frequency * 0.88, now)
  oscDrop.frequency.exponentialRampToValueAtTime(frequency, now + 0.024)
  dropGain.gain.setValueAtTime(0.0001, now)
  dropGain.gain.linearRampToValueAtTime(peakGain, now + 0.01)
  dropGain.gain.exponentialRampToValueAtTime(peakGain * 0.26, now + duration * 0.35)
  dropGain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
  oscDrop.connect(dropGain)
  dropGain.connect(filter)

  // 拇指琴轻微指尖泛音（36ms 瞬态）
  const oscPluck = ctx.createOscillator()
  const pluckGain = ctx.createGain()
  const pluckDur = 0.038
  oscPluck.type = 'sine'
  oscPluck.frequency.setValueAtTime(Math.min(1800, frequency * 2.96), now)
  pluckGain.gain.setValueAtTime(0.0001, now)
  pluckGain.gain.linearRampToValueAtTime(peakGain * 0.05, now + 0.004)
  pluckGain.gain.exponentialRampToValueAtTime(0.0001, now + pluckDur)
  oscPluck.connect(pluckGain)
  pluckGain.connect(filter)

  oscDrop.start(now)
  oscPluck.start(now)
  oscDrop.stop(now + duration + 0.025)
  oscPluck.stop(now + pluckDur + 0.015)
  oscillators.push(oscDrop, oscPluck)
}

type ChimeScene =
  | { type: 'due-reminder' }
  | { type: 'pomodoro-complete' }
  | { type: 'break-complete' }
  | { type: 'meditation-alarm'; kind: 'work-done' | 'break-done' }

function renderScenePhrase(
  session: PhraseSession,
  preset: SoundPresetId,
  scene: ChimeScene
): void {
  switch (preset) {
    case 'singing-bowl': {
      if (scene.type === 'due-reminder') {
        scheduleSingingBowlNote(session, 293.66, 0, 1.45, 0.24) // D4
        scheduleSingingBowlNote(session, 440.0, 0.28, 1.35, 0.17) // A4
      } else if (scene.type === 'pomodoro-complete') {
        scheduleSingingBowlNote(session, 261.63, 0, 1.55, 0.23) // C4
        scheduleSingingBowlNote(session, 329.63, 0.28, 1.5, 0.2) // E4
        scheduleSingingBowlNote(session, 392.0, 0.56, 1.75, 0.21) // G4
      } else if (scene.type === 'break-complete') {
        scheduleSingingBowlNote(session, 220.0, 0, 1.55, 0.23) // A3
        scheduleSingingBowlNote(session, 293.66, 0.32, 1.65, 0.21) // D4
      } else if (scene.kind === 'break-done') {
        // 闭眼冥想/休息唤醒：温厚 C4 -> G4 双钵余韵（留足呼吸空间）
        scheduleSingingBowlNote(session, 261.63, 0, 2.35, 0.26) // C4
        scheduleSingingBowlNote(session, 392.0, 0.44, 2.15, 0.18) // G4
      } else {
        scheduleSingingBowlNote(session, 293.66, 0, 2.25, 0.25) // D4
        scheduleSingingBowlNote(session, 440.0, 0.42, 2.05, 0.18) // A4
      }
      return
    }

    case 'felt-piano': {
      if (scene.type === 'due-reminder') {
        scheduleFeltPianoNote(session, 349.23, 0, 0.78, 0.21) // F4
        scheduleFeltPianoNote(session, 523.25, 0.11, 0.88, 0.2) // C5
      } else if (scene.type === 'pomodoro-complete') {
        // 柔和琶音 Fmaj7
        scheduleFeltPianoNote(session, 349.23, 0, 0.95, 0.18) // F4
        scheduleFeltPianoNote(session, 440.0, 0.09, 0.95, 0.17) // A4
        scheduleFeltPianoNote(session, 523.25, 0.18, 1.0, 0.17) // C5
        scheduleFeltPianoNote(session, 659.25, 0.28, 1.15, 0.16) // E5
      } else if (scene.type === 'break-complete') {
        scheduleFeltPianoNote(session, 261.63, 0, 0.85, 0.19) // C4
        scheduleFeltPianoNote(session, 293.66, 0.11, 0.88, 0.18) // D4
        scheduleFeltPianoNote(session, 392.0, 0.22, 1.02, 0.19) // G4
      } else if (scene.kind === 'break-done') {
        // 持续闹钟：绵软 Cmaj7 慢速琶音
        scheduleFeltPianoNote(session, 261.63, 0, 1.55, 0.19) // C4
        scheduleFeltPianoNote(session, 329.63, 0.15, 1.5, 0.17) // E4
        scheduleFeltPianoNote(session, 392.0, 0.3, 1.55, 0.17) // G4
        scheduleFeltPianoNote(session, 493.88, 0.46, 1.7, 0.16) // B4
      } else {
        scheduleFeltPianoNote(session, 293.66, 0, 1.5, 0.19) // D4
        scheduleFeltPianoNote(session, 392.0, 0.15, 1.5, 0.17) // G4
        scheduleFeltPianoNote(session, 440.0, 0.3, 1.55, 0.17) // A4
        scheduleFeltPianoNote(session, 493.88, 0.46, 1.65, 0.16) // B4
      }
      return
    }

    case 'water-drop': {
      if (scene.type === 'due-reminder') {
        scheduleWaterDropNote(session, 293.66, 0, 0.34, 0.23) // D4
        scheduleWaterDropNote(session, 440.0, 0.12, 0.44, 0.22) // A4
      } else if (scene.type === 'pomodoro-complete') {
        scheduleWaterDropNote(session, 293.66, 0, 0.32, 0.22) // D4
        scheduleWaterDropNote(session, 369.99, 0.12, 0.36, 0.22) // F#4
        scheduleWaterDropNote(session, 440.0, 0.25, 0.5, 0.23) // A4
      } else if (scene.type === 'break-complete') {
        scheduleWaterDropNote(session, 329.63, 0, 0.32, 0.21) // E4
        scheduleWaterDropNote(session, 440.0, 0.14, 0.46, 0.22) // A4
      } else if (scene.kind === 'break-done') {
        scheduleWaterDropNote(session, 261.63, 0, 0.52, 0.24) // C4
        scheduleWaterDropNote(session, 392.0, 0.22, 0.56, 0.22) // G4
        scheduleWaterDropNote(session, 440.0, 0.46, 0.68, 0.2) // A4
      } else {
        scheduleWaterDropNote(session, 293.66, 0, 0.5, 0.24) // D4
        scheduleWaterDropNote(session, 440.0, 0.2, 0.54, 0.22) // A4
        scheduleWaterDropNote(session, 587.33, 0.44, 0.66, 0.19) // D5
      }
      return
    }

    case 'marimba':
    default: {
      if (scene.type === 'due-reminder') {
        scheduleMarimbaNote(session, 261.63, 0, 0.46, 0.24) // C4
        scheduleMarimbaNote(session, 392.0, 0.13, 0.58, 0.24) // G4
      } else if (scene.type === 'pomodoro-complete') {
        scheduleMarimbaNote(session, 261.63, 0, 0.44, 0.22) // C4
        scheduleMarimbaNote(session, 329.63, 0.12, 0.46, 0.22) // E4
        scheduleMarimbaNote(session, 392.0, 0.25, 0.5, 0.22) // G4
        scheduleMarimbaNote(session, 587.33, 0.39, 0.68, 0.21) // D5
      } else if (scene.type === 'break-complete') {
        scheduleMarimbaNote(session, 293.66, 0, 0.44, 0.22) // D4
        scheduleMarimbaNote(session, 392.0, 0.15, 0.58, 0.23) // G4
      } else if (scene.kind === 'break-done') {
        // 持续闹钟：软毛线槌舒缓木琴琶音（F4 -> A4 -> C5）
        scheduleMarimbaNote(session, 349.23, 0, 0.95, 0.23, true) // F4
        scheduleMarimbaNote(session, 440.0, 0.25, 1.0, 0.22, true) // A4
        scheduleMarimbaNote(session, 523.25, 0.52, 1.2, 0.22, true) // C5
      } else {
        scheduleMarimbaNote(session, 261.63, 0, 0.92, 0.23, true) // C4
        scheduleMarimbaNote(session, 392.0, 0.24, 0.98, 0.22, true) // G4
        scheduleMarimbaNote(session, 523.25, 0.5, 1.18, 0.21, true) // C5
      }
      return
    }
  }
}

function triggerScene(
  scene: ChimeScene,
  volume: SoundVolumeLevel,
  preset: SoundPresetId,
  intensityScale = 1,
  asPreview = false
): void {
  const engine = getAudioEngine()
  if (!engine) return
  try {
    if (asPreview) {
      stopActivePreview()
    }
    const session = createPhraseSession(engine, volume, intensityScale)
    renderScenePhrase(session, preset, scene)
    if (asPreview) {
      activePreview = {
        ctx: session.ctx,
        gainNode: session.phraseGain,
        oscillators: session.oscillators
      }
    }
  } catch {
    // ignore audio playback failures
  }
}

/**
 * 待办到期柔和提醒音
 */
export function playDueReminderChime(
  volume: SoundVolumeLevel = 'medium',
  preset: SoundPresetId = 'marimba'
): void {
  triggerScene({ type: 'due-reminder' }, volume, preset, 1, false)
}

/**
 * 番茄钟自然结束提示音（轻柔单次模式）
 */
export function playPomodoroCompleteChime(
  volume: SoundVolumeLevel = 'medium',
  preset: SoundPresetId = 'marimba'
): void {
  triggerScene({ type: 'pomodoro-complete' }, volume, preset, 1, false)
}

/**
 * 休息结束轻柔提示音（轻柔单次模式）
 */
export function playBreakCompleteChime(
  volume: SoundVolumeLevel = 'medium',
  preset: SoundPresetId = 'marimba'
): void {
  triggerScene({ type: 'break-complete' }, volume, preset, 1, false)
}

/**
 * 持续闹钟模式单拍舒缓提示音（支持 intensityScale 实现前 3 声渐强唤醒）
 */
export function playMeditationAlarmChime(
  kind: 'work-done' | 'break-done',
  volume: SoundVolumeLevel = 'medium',
  preset: SoundPresetId = 'marimba',
  intensityScale = 1
): void {
  triggerScene({ type: 'meditation-alarm', kind }, volume, preset, intensityScale, false)
}

/**
 * 设置页专用试听：按当前所选档位 100% 音量播放，并在切换时 35ms 平滑淡出上一声试听
 */
export function previewSoundPreset(
  preset: SoundPresetId = 'marimba',
  alarmMode: PomodoroAlarmMode = 'once',
  volume: SoundVolumeLevel = 'medium'
): void {
  const scene: ChimeScene =
    alarmMode === 'alarm'
      ? { type: 'meditation-alarm', kind: 'break-done' }
      : { type: 'due-reminder' }
  triggerScene(scene, volume, preset, 1, true)
}
