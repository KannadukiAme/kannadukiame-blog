export interface Live2DVoicePlayOptions {
  /** Called per frame with mouth openness (0..1), or `null` when playback stops and mouth should be released */
  onLipSync?: (openY: number | null) => void
  /** Called once the clip is decoded and starts playing */
  onStart?: (durationMs: number) => void
  /** Called when playback ends naturally or is interrupted */
  onEnd?: () => void
}

const DEFAULT_VOLUME = 0.85
const FFT_SIZE = 256
const NOISE_FLOOR = 0.012
const RMS_GAIN = 5.5
const RESPONSE_EXPONENT = 0.78
const ATTACK_ALPHA = 0.55
const RELEASE_ALPHA = 0.28
const SNAP_ZERO_THRESHOLD = 0.008

type AudioContextCtor = typeof AudioContext

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null
  return (
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: AudioContextCtor })
      .webkitAudioContext ??
    null
  )
}

export class Live2DVoiceController {
  private ctx: AudioContext | null = null
  private analyser: AnalyserNode | null = null
  private gainNode: GainNode | null = null
  private timeDomainBuffer: Float32Array<ArrayBuffer> | null = null
  private byteDomainBuffer: Uint8Array<ArrayBuffer> | null = null
  private bufferCache = new Map<string, Promise<AudioBuffer>>()

  private activeSource: AudioBufferSourceNode | null = null
  private activeOnLipSync: ((openY: number | null) => void) | null = null
  private activeOnEnd: (() => void) | null = null
  private rafId: number | null = null
  private smoothedOpenY = 0
  private playSeq = 0

  private muted = false
  private volume = DEFAULT_VOLUME
  private destroyed = false

  constructor(options?: { muted?: boolean; volume?: number }) {
    this.muted = options?.muted ?? false
    this.volume = clamp01(options?.volume ?? DEFAULT_VOLUME)
  }

  private ensureGraph(): AudioContext | null {
    if (this.destroyed) return null
    if (this.ctx) return this.ctx

    const Ctor = getAudioContextCtor()
    if (!Ctor) return null

    const ctx = new Ctor()
    const analyser = ctx.createAnalyser()
    analyser.fftSize = FFT_SIZE
    analyser.smoothingTimeConstant = 0.2

    const gainNode = ctx.createGain()
    gainNode.gain.value = this.volume

    // Route source -> analyser -> gain -> destination so volume changes do not weaken lip-sync
    analyser.connect(gainNode)
    gainNode.connect(ctx.destination)

    this.ctx = ctx
    this.analyser = analyser
    this.gainNode = gainNode
    this.timeDomainBuffer = new Float32Array(
      new ArrayBuffer(analyser.fftSize * Float32Array.BYTES_PER_ELEMENT)
    )
    this.byteDomainBuffer = new Uint8Array(new ArrayBuffer(analyser.fftSize))
    return ctx
  }

  private loadBuffer(ctx: AudioContext, url: string): Promise<AudioBuffer> {
    const cached = this.bufferCache.get(url)
    if (cached) return cached

    const promise = (async () => {
      const response = await fetch(url)
      if (!response.ok) {
        throw new Error(`Failed to fetch voice audio (${response.status}): ${url}`)
      }
      const data = await response.arrayBuffer()
      return await ctx.decodeAudioData(data)
    })().catch((err) => {
      this.bufferCache.delete(url)
      throw err
    })

    this.bufferCache.set(url, promise)
    return promise
  }

  private sampleMouthOpenY(): number {
    const analyser = this.analyser
    if (!analyser) return 0

    let sumSquares = 0
    let length = 0

    if (
      typeof analyser.getFloatTimeDomainData === 'function' &&
      this.timeDomainBuffer
    ) {
      analyser.getFloatTimeDomainData(this.timeDomainBuffer)
      length = this.timeDomainBuffer.length
      for (let i = 0; i < length; i++) {
        const s = this.timeDomainBuffer[i]
        sumSquares += s * s
      }
    } else if (this.byteDomainBuffer) {
      analyser.getByteTimeDomainData(this.byteDomainBuffer)
      length = this.byteDomainBuffer.length
      for (let i = 0; i < length; i++) {
        const s = (this.byteDomainBuffer[i] - 128) / 128
        sumSquares += s * s
      }
    }

    if (length === 0) return 0
    const rms = Math.sqrt(sumSquares / length)
    const normalized = Math.max(0, rms - NOISE_FLOOR) * RMS_GAIN
    const target =
      normalized > 0
        ? Math.min(1, Math.pow(normalized, RESPONSE_EXPONENT))
        : 0

    const alpha = target > this.smoothedOpenY ? ATTACK_ALPHA : RELEASE_ALPHA
    this.smoothedOpenY += (target - this.smoothedOpenY) * alpha
    if (target === 0 && this.smoothedOpenY < SNAP_ZERO_THRESHOLD) {
      this.smoothedOpenY = 0
    }
    return this.smoothedOpenY
  }

  private startLipSyncLoop() {
    this.stopLipSyncLoop()
    this.smoothedOpenY = 0

    const tick = () => {
      if (!this.activeSource || this.destroyed) {
        this.rafId = null
        return
      }
      const openY = this.sampleMouthOpenY()
      this.activeOnLipSync?.(openY)
      this.rafId = requestAnimationFrame(tick)
    }

    this.rafId = requestAnimationFrame(tick)
  }

  private stopLipSyncLoop() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
    this.smoothedOpenY = 0
  }

  private cleanupActive(releaseLipSync: boolean) {
    this.stopLipSyncLoop()

    const source = this.activeSource
    const onLipSync = this.activeOnLipSync
    const onEnd = this.activeOnEnd

    this.activeSource = null
    this.activeOnLipSync = null
    this.activeOnEnd = null

    if (source) {
      source.onended = null
      try {
        source.stop()
      } catch {
        // Already stopped
      }
      try {
        source.disconnect()
      } catch {
        // Already disconnected
      }
    }

    if (releaseLipSync) {
      onLipSync?.(null)
    }
    onEnd?.()
  }

  async play(
    url: string,
    options?: Live2DVoicePlayOptions
  ): Promise<boolean> {
    if (this.destroyed || this.muted || !url) return false

    const seq = ++this.playSeq
    this.cleanupActive(true)

    const ctx = this.ensureGraph()
    if (!ctx || !this.analyser) return false

    try {
      if (ctx.state === 'suspended') {
        await ctx.resume()
      }
    } catch {
      return false
    }

    if (
      seq !== this.playSeq ||
      this.destroyed ||
      this.muted ||
      ctx.state !== 'running'
    ) {
      return false
    }

    let buffer: AudioBuffer
    try {
      buffer = await this.loadBuffer(ctx, url)
    } catch {
      return false
    }

    if (seq !== this.playSeq || this.destroyed || this.muted) {
      return false
    }

    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.connect(this.analyser)

    this.activeSource = source
    this.activeOnLipSync = options?.onLipSync ?? null
    this.activeOnEnd = options?.onEnd ?? null

    source.onended = () => {
      if (this.activeSource !== source) return
      this.cleanupActive(true)
    }

    const durationMs = Math.ceil(buffer.duration * 1000)
    options?.onStart?.(durationMs)

    try {
      source.start(0)
    } catch {
      this.cleanupActive(true)
      return false
    }

    this.startLipSyncLoop()
    return true
  }

  stop() {
    this.playSeq += 1
    this.cleanupActive(true)
  }

  setMuted(muted: boolean) {
    this.muted = muted
    if (muted) {
      this.stop()
    }
  }

  isMuted(): boolean {
    return this.muted
  }

  isPlaying(): boolean {
    return this.activeSource !== null
  }

  setVolume(volume: number) {
    this.volume = clamp01(volume)
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setValueAtTime(this.volume, this.ctx.currentTime)
    }
  }

  destroy() {
    if (this.destroyed) return
    this.destroyed = true
    this.stop()
    this.bufferCache.clear()
    const ctx = this.ctx
    this.ctx = null
    this.analyser = null
    this.gainNode = null
    this.timeDomainBuffer = null
    this.byteDomainBuffer = null
    if (ctx && ctx.state !== 'closed') {
      void ctx.close().catch(() => {})
    }
  }
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_VOLUME
  return Math.max(0, Math.min(1, value))
}
