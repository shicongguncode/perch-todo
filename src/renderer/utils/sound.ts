let sharedAudioCtx: AudioContext | null = null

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
  peakGain: number
): void {
  const now = ctx.currentTime + startOffset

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
  gainNode.gain.exponentialRampToValueAtTime(peakGain, now + 0.015)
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
 * 到期提醒双音轻玻璃提示音
 */
export function playDueReminderChime(): void {
  const ctx = getAudioContext()
  if (!ctx) return
  try {
    playGlassTone(ctx, 1046.5, 0, 0.34, 0.14) // C6
    playGlassTone(ctx, 1318.5, 0.14, 0.45, 0.15) // E6
  } catch {
    // ignore audio playback failures
  }
}

/**
 * 番茄钟自然结束三连玻璃提示音
 */
export function playPomodoroCompleteChime(): void {
  const ctx = getAudioContext()
  if (!ctx) return
  try {
    playGlassTone(ctx, 880, 0, 0.32, 0.14) // A5
    playGlassTone(ctx, 1108.73, 0.15, 0.34, 0.14) // C#6
    playGlassTone(ctx, 1318.51, 0.31, 0.62, 0.16) // E6
  } catch {
    // ignore
  }
}

/**
 * 休息结束轻柔双音提示音
 */
export function playBreakCompleteChime(): void {
  const ctx = getAudioContext()
  if (!ctx) return
  try {
    playGlassTone(ctx, 783.99, 0, 0.3, 0.12) // G5
    playGlassTone(ctx, 1046.5, 0.16, 0.48, 0.14) // C6
  } catch {
    // ignore
  }
}
