import type { SoundVolumeLevel } from '@shared/types'

let sharedAudioCtx: AudioContext | null = null

const VOLUME_SCALE: Record<SoundVolumeLevel, number> = {
  low: 0.72,
  medium: 1.25,
  high: 2.0
}

function getVolumeScale(volume: SoundVolumeLevel = 'medium'): number {
  return VOLUME_SCALE[volume] ?? VOLUME_SCALE.medium
}

function getAudioContext(): AudioContext | null {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return null
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx()
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume()
    }
    return sharedAudioCtx
  } catch {
    return null
  }
}

function playGlassTone(
  ctx: AudioContext,
  frequency: number,
  startOffset: number,
  duration: number,
  peakGain: number,
  volume: SoundVolumeLevel = 'medium'
): void {
  const now = ctx.currentTime + startOffset
  const scaledGain = Math.min(0.45, Math.max(0.01, peakGain * getVolumeScale(volume)))

  const oscMain = ctx.createOscillator()
  const oscHarmonic = ctx.createOscillator()
  const gainNode = ctx.createGain()

  oscMain.type = 'sine'
  oscMain.frequency.setValueAtTime(frequency, now)

  oscHarmonic.type = 'triangle'
  oscHarmonic.frequency.setValueAtTime(frequency * 2, now)

  const harmonicGain = ctx.createGain()
  harmonicGain.gain.setValueAtTime(0.14, now)

  gainNode.gain.setValueAtTime(0.0001, now)
  gainNode.gain.exponentialRampToValueAtTime(scaledGain, now + 0.015)
  gainNode.gain.exponentialRampToValueAtTime(0.0001, now + duration)

  oscMain.connect(gainNode)
  oscHarmonic.connect(harmonicGain)
  harmonicGain.connect(gainNode)
  gainNode.connect(ctx.destination)

  oscMain.start(now)
  oscHarmonic.start(now)
  oscMain.stop(now + duration + 0.02)
  oscHarmonic.stop(now + duration + 0.02)
}

/**
 * 温润冥想钟鸣（平缓起音 + 悠长自然余韵，闭眼冥想时清晰可闻又不刺耳）
 */
function playWarmBellTone(
  ctx: AudioContext,
  frequency: number,
  startOffset: number,
  duration: number,
  peakGain: number,
  volume: SoundVolumeLevel = 'medium'
): void {
  const now = ctx.currentTime + startOffset
  const scaledGain = Math.min(0.48, Math.max(0.01, peakGain * getVolumeScale(volume)))

  const oscBase = ctx.createOscillator()
  const oscOctave = ctx.createOscillator()
  const oscShimmer = ctx.createOscillator()
  const gainNode = ctx.createGain()

  oscBase.type = 'sine'
  oscBase.frequency.setValueAtTime(frequency, now)

  oscOctave.type = 'sine'
  oscOctave.frequency.setValueAtTime(frequency * 2, now)

  oscShimmer.type = 'triangle'
  oscShimmer.frequency.setValueAtTime(frequency * 2.998, now)

  const octaveGain = ctx.createGain()
  octaveGain.gain.setValueAtTime(0.22, now)

  const shimmerGain = ctx.createGain()
  shimmerGain.gain.setValueAtTime(0.055, now)

  gainNode.gain.setValueAtTime(0.0001, now)
  gainNode.gain.exponentialRampToValueAtTime(scaledGain, now + 0.028)
  gainNode.gain.exponentialRampToValueAtTime(scaledGain * 0.42, now + duration * 0.35)
  gainNode.gain.exponentialRampToValueAtTime(0.0001, now + duration)

  oscBase.connect(gainNode)
  oscOctave.connect(octaveGain)
  octaveGain.connect(gainNode)
  oscShimmer.connect(shimmerGain)
  shimmerGain.connect(gainNode)
  gainNode.connect(ctx.destination)

  oscBase.start(now)
  oscOctave.start(now)
  oscShimmer.start(now)
  oscBase.stop(now + duration + 0.03)
  oscOctave.stop(now + duration + 0.03)
  oscShimmer.stop(now + duration + 0.03)
}

/**
 * 到期提醒双音轻玻璃提示音
 */
export function playDueReminderChime(volume: SoundVolumeLevel = 'medium'): void {
  const ctx = getAudioContext()
  if (!ctx) return
  try {
    playGlassTone(ctx, 1046.5, 0, 0.34, 0.14, volume) // C6
    playGlassTone(ctx, 1318.5, 0.14, 0.45, 0.15, volume) // E6
  } catch {
    // ignore audio playback failures
  }
}

/**
 * 番茄钟自然结束三连玻璃提示音（轻柔单次模式）
 */
export function playPomodoroCompleteChime(volume: SoundVolumeLevel = 'medium'): void {
  const ctx = getAudioContext()
  if (!ctx) return
  try {
    playGlassTone(ctx, 880, 0, 0.32, 0.14, volume) // A5
    playGlassTone(ctx, 1108.73, 0.15, 0.34, 0.14, volume) // C#6
    playGlassTone(ctx, 1318.51, 0.31, 0.62, 0.16, volume) // E6
  } catch {
    // ignore
  }
}

/**
 * 休息结束轻柔双音提示音（轻柔单次模式）
 */
export function playBreakCompleteChime(volume: SoundVolumeLevel = 'medium'): void {
  const ctx = getAudioContext()
  if (!ctx) return
  try {
    playGlassTone(ctx, 783.99, 0, 0.3, 0.12, volume) // G5
    playGlassTone(ctx, 1046.5, 0.16, 0.48, 0.14, volume) // C6
  } catch {
    // ignore
  }
}

/**
 * 持续闹钟模式单拍钟鸣（适合闭眼冥想/离开工位：温暖、通透、有存在感但不惊人）
 */
export function playMeditationAlarmChime(
  kind: 'work-done' | 'break-done',
  volume: SoundVolumeLevel = 'medium'
): void {
  const ctx = getAudioContext()
  if (!ctx) return
  try {
    if (kind === 'break-done') {
      // 休息/冥想结束：温暖 F 大三和弦钟鸣（F5 → A5 → C6），柔缓唤醒
      playWarmBellTone(ctx, 698.46, 0, 1.15, 0.17, volume) // F5
      playWarmBellTone(ctx, 880.0, 0.24, 1.2, 0.18, volume) // A5
      playWarmBellTone(ctx, 1046.5, 0.5, 1.45, 0.2, volume) // C6
    } else {
      // 专注结束：明朗 A 大三和弦钟鸣（A5 → C#6 → E6）
      playWarmBellTone(ctx, 880.0, 0, 0.95, 0.16, volume) // A5
      playWarmBellTone(ctx, 1108.73, 0.22, 1.05, 0.17, volume) // C#6
      playWarmBellTone(ctx, 1318.51, 0.44, 1.35, 0.19, volume) // E6
    }
  } catch {
    // ignore
  }
}
