import { beforeEach, describe, expect, it } from 'vitest'
import type { SoundPresetId } from '@shared/types'
import {
  playBreakCompleteChime,
  playDueReminderChime,
  playMeditationAlarmChime,
  playPomodoroCompleteChime,
  previewSoundPreset,
  stopActivePreview
} from '../sound'

interface ParamEvent {
  op: 'set' | 'linear' | 'exp' | 'cancel'
  value: number
  time: number
}

class MockAudioParam {
  public value: number
  public events: ParamEvent[] = []

  constructor(initial = 0) {
    this.value = initial
  }

  setValueAtTime(value: number, time: number): void {
    this.value = value
    this.events.push({ op: 'set', value, time })
  }

  linearRampToValueAtTime(value: number, time: number): void {
    this.value = value
    this.events.push({ op: 'linear', value, time })
  }

  exponentialRampToValueAtTime(value: number, time: number): void {
    this.value = value
    this.events.push({ op: 'exp', value, time })
  }

  cancelScheduledValues(time: number): void {
    this.events.push({ op: 'cancel', value: this.value, time })
  }
}

class MockAudioNode {
  public connections: unknown[] = []
  connect(target: unknown): unknown {
    this.connections.push(target)
    return target
  }
  disconnect(): void {
    // no-op
  }
}

class MockOscillatorNode extends MockAudioNode {
  public type: OscillatorType = 'sine'
  public frequency = new MockAudioParam(440)
  public detune = new MockAudioParam(0)
  public startedAt: number | null = null
  public stoppedAt: number | null = null

  start(when = 0): void {
    this.startedAt = when
  }

  stop(when = 0): void {
    this.stoppedAt = when
  }
}

class MockGainNode extends MockAudioNode {
  public gain = new MockAudioParam(1)
}

class MockBiquadFilterNode extends MockAudioNode {
  public type: BiquadFilterType = 'lowpass'
  public frequency = new MockAudioParam(1000)
  public Q = new MockAudioParam(1)
}

class MockDynamicsCompressorNode extends MockAudioNode {
  public threshold = new MockAudioParam(-24)
  public knee = new MockAudioParam(30)
  public ratio = new MockAudioParam(12)
  public attack = new MockAudioParam(0.003)
  public release = new MockAudioParam(0.25)
}

class MockAudioContext {
  public currentTime = 0
  public state: AudioContextState = 'running'
  public destination = { kind: 'destination' }
  public oscillators: MockOscillatorNode[] = []
  public gains: MockGainNode[] = []
  public filters: MockBiquadFilterNode[] = []
  public compressors: MockDynamicsCompressorNode[] = []

  async resume(): Promise<void> {
    this.state = 'running'
  }

  createOscillator(): MockOscillatorNode {
    const node = new MockOscillatorNode()
    this.oscillators.push(node)
    return node
  }

  createGain(): MockGainNode {
    const node = new MockGainNode()
    this.gains.push(node)
    return node
  }

  createBiquadFilter(): MockBiquadFilterNode {
    const node = new MockBiquadFilterNode()
    this.filters.push(node)
    return node
  }

  createDynamicsCompressor(): MockDynamicsCompressorNode {
    const node = new MockDynamicsCompressorNode()
    this.compressors.push(node)
    return node
  }
}

let activeCtx: MockAudioContext

beforeEach(() => {
  activeCtx = new MockAudioContext()
  const Ctor = function (this: unknown) {
    return activeCtx
  } as unknown as typeof AudioContext
  ;(globalThis as unknown as { window: { AudioContext: typeof AudioContext } }).window = {
    AudioContext: Ctor
  }
})

describe('warm acoustic synthesis engine', () => {
  const presets: SoundPresetId[] = ['marimba', 'singing-bowl', 'felt-piano', 'water-drop']

  it('keeps all 4 presets in warm fundamental register (<= 550 Hz) with lowpass filtering and master soft limiter', () => {
    for (const preset of presets) {
      const triggers = [
        () => playDueReminderChime('medium', preset),
        () => playPomodoroCompleteChime('medium', preset),
        () => playBreakCompleteChime('medium', preset),
        () => playMeditationAlarmChime('work-done', 'medium', preset),
        () => playMeditationAlarmChime('break-done', 'medium', preset)
      ]

      for (const trigger of triggers) {
        const oscBefore = activeCtx.oscillators.length
        const filterBefore = activeCtx.filters.length
        trigger()

        const newOscs = activeCtx.oscillators.slice(oscBefore)
        const newFilters = activeCtx.filters.slice(filterBefore)

        expect(newOscs.length).toBeGreaterThan(0)
        expect(newFilters.some((f) => f.type === 'lowpass')).toBe(true)
        expect(activeCtx.compressors.length).toBeGreaterThanOrEqual(1)
        expect(
          activeCtx.compressors[0].connections.includes(activeCtx.destination)
        ).toBe(true)

        const startFreqs = newOscs.map(
          (o) => o.frequency.events[0]?.value ?? o.frequency.value
        )
        const minFundamental = Math.min(...startFreqs)
        expect(minFundamental).toBeGreaterThanOrEqual(180)
        expect(minFundamental).toBeLessThanOrEqual(550)
      }
    }
  })

  it('calibrates low/medium/high logarithmically (low <= 40% of medium) and scales progressive alarm intensity', () => {
    const measurePhraseScale = (fn: () => void): number => {
      const before = activeCtx.gains.length
      fn()
      const created = activeCtx.gains.slice(before)
      // Phrase gain node sits directly before master bus with a constant setValueAtTime scale
      const phraseCandidates = created
        .map((g) => g.gain.events)
        .filter((evts) => evts.length === 1 && evts[0].op === 'set' && evts[0].value > 0.15)
      if (phraseCandidates.length > 0) {
        return phraseCandidates[0][0].value
      }
      // Fallback: maximum ramp target across voice envelope gains
      const allTargets = created.flatMap((g) =>
        g.gain.events.filter((e) => e.op === 'linear' || e.op === 'exp').map((e) => e.value)
      )
      return Math.max(...allTargets)
    }

    const lowGain = measurePhraseScale(() => playDueReminderChime('low', 'marimba'))
    const medGain = measurePhraseScale(() => playDueReminderChime('medium', 'marimba'))
    const highGain = measurePhraseScale(() => playDueReminderChime('high', 'marimba'))

    expect(lowGain).toBeLessThan(medGain)
    expect(medGain).toBeLessThan(highGain)
    expect(lowGain / medGain).toBeLessThanOrEqual(0.4)

    const strike1 = measurePhraseScale(() =>
      playMeditationAlarmChime('break-done', 'medium', 'singing-bowl', 0.45)
    )
    const strike2 = measurePhraseScale(() =>
      playMeditationAlarmChime('break-done', 'medium', 'singing-bowl', 0.72)
    )
    const strike3 = measurePhraseScale(() =>
      playMeditationAlarmChime('break-done', 'medium', 'singing-bowl', 1.0)
    )

    expect(strike1).toBeLessThan(strike2)
    expect(strike2).toBeLessThan(strike3)
    expect(strike1 / strike3).toBeCloseTo(0.45, 2)
    expect(strike2 / strike3).toBeCloseTo(0.72, 2)
  })

  it('fades out previous preview within 35ms on rapid preset switching or stopActivePreview', () => {
    activeCtx.currentTime = 1.0
    previewSoundPreset('singing-bowl', 'alarm', 'medium')
    const gainsAfterFirst = [...activeCtx.gains]

    activeCtx.currentTime = 1.15
    previewSoundPreset('marimba', 'alarm', 'medium')

    const fadedFirst = gainsAfterFirst.find((g) =>
      g.gain.events.some((e) => e.op === 'cancel' && Math.abs(e.time - 1.15) < 1e-6)
    )
    expect(fadedFirst).toBeDefined()
    const fadeRamp = fadedFirst!.gain.events.find(
      (e) => e.op === 'linear' && e.time > 1.15 && e.time <= 1.19
    )
    expect(fadeRamp).toBeDefined()
    expect(fadeRamp!.value).toBeLessThanOrEqual(0.0005)

    const gainsAfterSecond = activeCtx.gains.filter((g) => !gainsAfterFirst.includes(g))
    activeCtx.currentTime = 1.3
    stopActivePreview()

    const fadedSecond = gainsAfterSecond.find((g) =>
      g.gain.events.some((e) => e.op === 'cancel' && Math.abs(e.time - 1.3) < 1e-6)
    )
    expect(fadedSecond).toBeDefined()
  })
})
