<script lang="ts">
  import type { L2D } from 'l2d'
  import { onDestroy, onMount } from 'svelte'
  import { fly } from 'svelte/transition'
  import {
    DEFAULT_LIVE2D_LOCALE,
    DEFAULT_LIVE2D_MODEL_ID,
    LIVE2D_MODELS,
    getExpressionLabel,
    getLive2DMessages,
    getLive2DModelConfig,
    getMotionLabel,
    isLive2DModelId,
    type Live2DLocale,
    type Live2DModelId,
    type Live2DSpeechEntry,
    type Live2DSpeechLine,
    type Live2DVoiceClip
  } from '@i18n/live2d'
  import { Live2DVoiceController } from '@utils/live2d-voice'

  interface Props {
    locale?: Live2DLocale
  }

  interface MotionItem {
    group: string
    index: number
    file: string
    key: string
  }

  type PanelTab = 'expressions' | 'motions' | 'outfits' | 'voices'
  type TransformPhase = 'idle' | 'entering' | 'loading' | 'revealing'

  const OPENED_STORAGE_KEY = 'live2d-opened'
  const MODEL_STORAGE_KEY = 'live2d-model'
  const VOICE_ENABLED_STORAGE_KEY = 'live2d-voice-enabled'
  const GREETED_SESSION_KEY = 'live2d-greeted'
  const IDLE_DESTROY_DELAY_MS = 30_000
  const BUBBLE_DURATION_MS = 4_500
  const SPEECH_AFTER_VOICE_PAD_MS = 900
  const TAP_SETTLE_DELAY_MS = 380
  const TAP_COMBO_THRESHOLD = 4
  const TAP_COMBO_COOLDOWN_MS = 10_000
  const POST_COMBO_LOCK_MS = 1_500
  const SINGLE_TAP_SPEECH_COOLDOWN_MS = 1_500
  const UI_TAP_GUARD_MS = 100
  const TRANSFORM_EXIT_MS = 240
  const TRANSFORM_MIN_HOLD_MS = 340
  const TRANSFORM_REVEAL_MS = 480
  const SPARKLES = [
    { x: 22, y: 26, size: 14, delay: 0, dx: -18, dy: -22 },
    { x: 76, y: 24, size: 12, delay: 90, dx: 20, dy: -18 },
    { x: 18, y: 58, size: 10, delay: 160, dx: -22, dy: 8 },
    { x: 82, y: 56, size: 15, delay: 60, dx: 22, dy: 10 },
    { x: 34, y: 78, size: 11, delay: 130, dx: -14, dy: 20 },
    { x: 68, y: 74, size: 13, delay: 40, dx: 16, dy: 22 }
  ] as const

  let { locale = DEFAULT_LIVE2D_LOCALE }: Props = $props()

  let canvas: HTMLCanvasElement
  let controlsEl: HTMLDivElement | undefined
  let l2d: L2D | null = null
  let voiceController: Live2DVoiceController | null = null

  let isOpened = $state(false)
  let isReady = $state(false)
  let isSwitching = $state(false)
  let switchingModelId = $state<Live2DModelId | null>(null)
  let transformPhase = $state<TransformPhase>('idle')
  let isPanelOpen = $state(false)
  let activeTab = $state<PanelTab>('expressions')
  let currentModelId = $state<Live2DModelId>(DEFAULT_LIVE2D_MODEL_ID)
  let expressions = $state<string[]>([])
  let motions = $state<MotionItem[]>([])
  let activeExpression = $state<string | null>(null)
  let activeMotionKey = $state<string | null>(null)
  let speechText = $state<string | null>(null)
  let isVoiceEnabled = $state(true)
  let activeVoiceId = $state<string | null>(null)

  let destroyed = false
  let loadSeq = 0
  let speechSeq = 0
  let inFlightLoad: Promise<void> | null = null
  let destroyTimer: ReturnType<typeof setTimeout> | undefined
  let speechTimer: ReturnType<typeof setTimeout> | undefined
  let tapSettleTimer: ReturnType<typeof setTimeout> | undefined
  let transformTimer: ReturnType<typeof setTimeout> | undefined
  let lastLineIndexByPool: Record<string, number> = {}
  let lipSyncMin = 0
  let lipSyncMax = 1
  let tapBurstCount = 0
  let tapBurstArea: 'head' | 'body' | null = null
  let lastComboAt = 0
  let tapLockedUntil = 0
  let singleTapSpeechLockedUntil = 0
  let lastUiPointerDownAt = 0

  let messages = $derived(getLive2DMessages(locale))
  let toggleCopy = $derived(
    isOpened ? messages.toggle.hide : messages.toggle.show
  )
  let voiceToggleCopy = $derived(
    isVoiceEnabled ? messages.toolbar.voiceOn : messages.toolbar.voiceOff
  )
  let panelToggleCopy = $derived(
    isPanelOpen ? messages.toolbar.panelClose : messages.toolbar.panelOpen
  )
  let isVisible = $derived(isOpened && isReady)
  let translateYClass = $derived(
    isVisible ? 'translate-y-0' : 'translate-y-full'
  )

  function applyLipSync(openY: number | null) {
    if (!l2d || !isReady) return
    if (openY === null) {
      l2d.setParams({})
      return
    }
    const clamped = Math.max(0, Math.min(1, openY))
    const value = lipSyncMin + clamped * (lipSyncMax - lipSyncMin)
    l2d.setParams({ ParamMouthOpenY: value })
  }

  function stopVoice() {
    voiceController?.stop()
    activeVoiceId = null
    applyLipSync(null)
  }

  function setVoiceEnabled(enabled: boolean) {
    isVoiceEnabled = enabled
    voiceController?.setMuted(!enabled)
    if (!enabled) {
      activeVoiceId = null
      applyLipSync(null)
    }
    try {
      localStorage.setItem(VOICE_ENABLED_STORAGE_KEY, String(enabled))
    } catch {
      // Ignore storage errors
    }
  }

  function toggleVoice() {
    setVoiceEnabled(!isVoiceEnabled)
  }

  function scheduleSpeechHide(durationMs: number, seq: number) {
    clearTimeout(speechTimer)
    speechTimer = setTimeout(() => {
      if (seq !== speechSeq) return
      speechText = null
      speechTimer = undefined
    }, durationMs)
  }

  function showSpeech(
    entry: Live2DSpeechEntry,
    options?: { allowAudio?: boolean; forceAudio?: boolean }
  ) {
    if (!isOpened) return
    const line: Live2DSpeechLine =
      typeof entry === 'string' ? { id: '', text: entry } : entry
    const seq = ++speechSeq

    stopVoice()
    speechText = line.text
    scheduleSpeechHide(BUBBLE_DURATION_MS, seq)

    if (line.expression && isReady) {
      const codes =
        typeof line.expression === 'string'
          ? [line.expression]
          : line.expression
      const expr = findExpressionByCodes(codes)
      if (expr) applyExpression(expr)
    }

    if (line.motion && isReady) {
      const codes =
        typeof line.motion === 'string' ? [line.motion] : line.motion
      const motion = findMotionByCodes(codes)
      if (motion) applyMotion(motion, 3)
    }

    const canPlayAudio = Boolean(
      line.audio &&
        voiceController &&
        options?.allowAudio !== false &&
        (options?.forceAudio || isVoiceEnabled)
    )
    if (!canPlayAudio || !line.audio || !voiceController) return

    if (options?.forceAudio && !isVoiceEnabled) {
      setVoiceEnabled(true)
    }

    const clipId = line.id || line.audio
    activeVoiceId = clipId

    void voiceController
      .play(line.audio, {
        onStart: (durationMs) => {
          if (seq !== speechSeq || destroyed) return
          scheduleSpeechHide(
            Math.max(BUBBLE_DURATION_MS, durationMs + SPEECH_AFTER_VOICE_PAD_MS),
            seq
          )
        },
        onLipSync: applyLipSync,
        onEnd: () => {
          if (seq === speechSeq && activeVoiceId === clipId) {
            activeVoiceId = null
          }
        }
      })
      .then((started) => {
        if (!started && seq === speechSeq && activeVoiceId === clipId) {
          activeVoiceId = null
        }
      })
  }

  function playVoiceClip(clip: Live2DVoiceClip) {
    if (!isOpened || !isReady || isSwitching) return
    if (activeVoiceId === clip.id) {
      stopVoice()
      return
    }
    showSpeech(clip, { allowAudio: true, forceAudio: true })
  }

  function playRandomVoiceClip() {
    const clips = messages.voices
    if (clips.length === 0) return
    const candidates =
      clips.length > 1
        ? clips.filter((clip) => clip.id !== activeVoiceId)
        : clips
    const chosen = candidates[Math.floor(Math.random() * candidates.length)]
    showSpeech(chosen, { allowAudio: true, forceAudio: true })
  }

  function showRandomLine(
    poolKey: string,
    lines: readonly Live2DSpeechEntry[]
  ) {
    if (lines.length === 0) return
    const prev = lastLineIndexByPool[poolKey] ?? -1
    let idx = Math.floor(Math.random() * lines.length)
    if (idx === prev && lines.length > 1) {
      idx = (idx + 1) % lines.length
    }
    lastLineIndexByPool[poolKey] = idx
    showSpeech(lines[idx])
  }

  function getTimeGreeting(): Live2DSpeechEntry {
    const hour = new Date().getHours()
    const { greetings } = messages.speech
    if (hour >= 5 && hour < 11) return greetings.morning
    if (hour >= 11 && hour < 18) return greetings.afternoon
    if (hour >= 18 && hour < 23) return greetings.evening
    return greetings.lateNight
  }

  function nextFrame() {
    return new Promise<void>((resolve) => {
      requestAnimationFrame(() => resolve())
    })
  }

  function waitMs(ms: number) {
    return new Promise<void>((resolve) => {
      setTimeout(resolve, ms)
    })
  }

  function prefersReducedMotion(): boolean {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }

  function clearTransformState() {
    clearTimeout(transformTimer)
    transformTimer = undefined
    transformPhase = 'idle'
  }

  function findExpressionByCodes(codes: readonly string[]): string | undefined {
    for (const code of codes) {
      const match = expressions.find((id) => id.includes(`_${code}`))
      if (match) return match
    }
    return undefined
  }

  function findMotionByCodes(codes: readonly string[]): MotionItem | undefined {
    for (const code of codes) {
      const match = motions.find((item) => item.file.includes(`_${code}`))
      if (match) return match
    }
    return undefined
  }

  function applyExpression(id?: string) {
    if (!l2d || !isReady) return
    if (id) {
      l2d.setExpression(id)
      activeExpression = id
      return
    }
    if (expressions.length === 0) {
      l2d.setExpression()
      return
    }
    const candidates =
      expressions.length > 1
        ? expressions.filter((item) => item !== activeExpression)
        : expressions
    const chosen = candidates[Math.floor(Math.random() * candidates.length)]
    l2d.setExpression(chosen)
    activeExpression = chosen
  }

  function applyMotion(item?: MotionItem, priority = 3) {
    if (!l2d || !isReady) return
    if (item) {
      l2d.playMotion(item.group, item.index, priority)
      activeMotionKey = item.key
      return
    }
    if (motions.length === 0) {
      l2d.playMotion('Motion', undefined, priority)
      return
    }
    const candidates =
      motions.length > 1
        ? motions.filter((m) => m.key !== activeMotionKey)
        : motions
    const chosen = candidates[Math.floor(Math.random() * candidates.length)]
    l2d.playMotion(chosen.group, chosen.index, priority)
    activeMotionKey = chosen.key
  }

  function syncModelAssets() {
    if (!l2d) return
    expressions = l2d.getExpressions()
    const motionMap = l2d.getMotions()
    motions = Object.entries(motionMap).flatMap(([group, files]) =>
      files.map((file, index) => ({
        group,
        index,
        file,
        key: `${group}:${index}`
      }))
    )
    const mouthParam = l2d
      .getParams()
      .find((param) => param.id === 'ParamMouthOpenY')
    lipSyncMin = mouthParam ? mouthParam.min : 0
    lipSyncMax = mouthParam ? mouthParam.max : 1
    activeExpression = null
    activeMotionKey = null
  }

  function cancelPendingTap() {
    clearTimeout(tapSettleTimer)
    tapSettleTimer = undefined
    tapBurstCount = 0
    tapBurstArea = null
  }

  function releaseModel() {
    clearTimeout(destroyTimer)
    destroyTimer = undefined
    stopVoice()
    cancelPendingTap()
    clearTransformState()
    isPanelOpen = false
    if (l2d && isReady) {
      l2d.destroy()
      isReady = false
      expressions = []
      motions = []
      activeExpression = null
      activeMotionKey = null
    }
  }

  function scheduleIdleDestroy() {
    clearTimeout(destroyTimer)
    destroyTimer = setTimeout(() => {
      destroyTimer = undefined
      if (!isOpened && !inFlightLoad) {
        releaseModel()
      }
    }, IDLE_DESTROY_DELAY_MS)
  }

  function triggerSingleTap(area: 'head' | 'body') {
    if (!l2d || !isOpened || !isReady || isSwitching) return
    const now = performance.now()
    const canSpeak = now >= singleTapSpeechLockedUntil

    if (area === 'head') {
      applyExpression()
      if (canSpeak) {
        singleTapSpeechLockedUntil = now + SINGLE_TAP_SPEECH_COOLDOWN_MS
        showRandomLine('tapHead', messages.speech.tapHead)
      }
    } else {
      applyMotion(undefined, 3)
      if (canSpeak) {
        singleTapSpeechLockedUntil = now + SINGLE_TAP_SPEECH_COOLDOWN_MS
        showRandomLine('tapBody', messages.speech.tapBody)
      }
    }
  }

  function handleModelTap(areas: string[]) {
    if (!l2d || !isOpened || !isReady || isSwitching) return
    const hitHead = areas.includes('head')
    const hitBody = areas.includes('body')
    if (!hitHead && !hitBody) return

    const now = performance.now()
    if (now < tapLockedUntil) return

    const area: 'head' | 'body' = hitHead ? 'head' : 'body'
    tapBurstCount += 1
    tapBurstArea = tapBurstArea === 'head' || area === 'head' ? 'head' : 'body'
    clearTimeout(tapSettleTimer)
    tapSettleTimer = undefined

    if (tapBurstCount >= TAP_COMBO_THRESHOLD) {
      const settledArea = tapBurstArea
      cancelPendingTap()

      if (now - lastComboAt >= TAP_COMBO_COOLDOWN_MS) {
        lastComboAt = now
        tapLockedUntil = now + POST_COMBO_LOCK_MS
        singleTapSpeechLockedUntil = now + POST_COMBO_LOCK_MS
        const comboExpr = findExpressionByCodes(['051', '060', '020', '011'])
        applyExpression(comboExpr)
        applyMotion(undefined, 3)
        showRandomLine('tapCombo', messages.speech.tapCombo)
      } else {
        tapLockedUntil = now + 600
        triggerSingleTap(settledArea)
      }
      return
    }

    tapSettleTimer = setTimeout(() => {
      const settledArea = tapBurstArea
      cancelPendingTap()
      if (settledArea) {
        triggerSingleTap(settledArea)
      }
    }, TAP_SETTLE_DELAY_MS)
  }

  function loadModel(
    modelId: Live2DModelId = currentModelId,
    options: { force?: boolean; animateTransform?: boolean } = {}
  ): Promise<void> {
    if (!canvas || destroyed) return Promise.resolve()
    if (!options.force && isReady && modelId === currentModelId) {
      return Promise.resolve()
    }
    if (!options.force && inFlightLoad && modelId === currentModelId) {
      return inFlightLoad
    }

    const seq = ++loadSeq
    const wasReady = isReady
    const useTransform = Boolean(options.animateTransform && wasReady)
    const reduced = prefersReducedMotion()
    if (wasReady) {
      isSwitching = true
      switchingModelId = modelId
    }

    const task = (async () => {
      try {
        if (useTransform) {
          stopVoice()
          clearTransformState()
          clearTimeout(speechTimer)
          speechText = null
          transformPhase = 'entering'
          await waitMs(reduced ? 100 : TRANSFORM_EXIT_MS)
          if (destroyed || !canvas || seq !== loadSeq) return
          transformPhase = 'loading'
        }

        const holdStart = performance.now()
        const { init } = await import('l2d')
        if (destroyed || !canvas || seq !== loadSeq) return

        if (!l2d) {
          l2d = init(canvas)
          if (!l2d) return

          const pendingAreas = new Set<string>()
          let tapScheduled = false

          l2d.on('tap', (areaName: string) => {
            if (!isOpened || !isReady || isSwitching) return
            if (performance.now() - lastUiPointerDownAt < UI_TAP_GUARD_MS) {
              return
            }
            pendingAreas.add(areaName)
            if (tapScheduled) return
            tapScheduled = true

            queueMicrotask(() => {
              tapScheduled = false
              const areas = Array.from(pendingAreas)
              pendingAreas.clear()
              handleModelTap(areas)
            })
          })

          l2d.on('expressionchange', (id: string) => {
            if (id) activeExpression = id
          })

          l2d.on('motionstart', (group: string, index: number) => {
            activeMotionKey = `${group}:${index}`
          })
        }

        const config = getLive2DModelConfig(modelId)
        await l2d.load({
          path: config.path,
          scale: config.scale ?? 1,
          position: config.position ?? [0, 0],
          logLevel: 'error'
        })

        if (destroyed || seq !== loadSeq) {
          if (destroyed) {
            l2d.destroy()
            isReady = false
          }
          return
        }

        currentModelId = modelId
        syncModelAssets()

        const initialMotion = motions[0]
        if (initialMotion) {
          l2d.playMotion(initialMotion.group, initialMotion.index, 2)
          activeMotionKey = initialMotion.key
        } else {
          l2d.playMotion('Motion', undefined, 2)
        }

        const initialExpr =
          findExpressionByCodes(['000', '011']) ?? expressions[0]
        if (initialExpr) {
          l2d.setExpression(initialExpr)
          activeExpression = initialExpr
        } else {
          l2d.setExpression()
        }

        await nextFrame()

        if (destroyed || seq !== loadSeq) {
          if (destroyed) {
            l2d.destroy()
            isReady = false
          }
          return
        }

        if (useTransform && !reduced) {
          const elapsed = performance.now() - holdStart
          const remaining = TRANSFORM_MIN_HOLD_MS - elapsed
          if (remaining > 0) {
            await waitMs(remaining)
            if (destroyed || seq !== loadSeq) return
          }
        }

        isReady = true

        if (useTransform) {
          transformPhase = 'revealing'
          const revealMs = reduced ? 160 : TRANSFORM_REVEAL_MS
          transformTimer = setTimeout(() => {
            if (seq === loadSeq) {
              transformPhase = 'idle'
              transformTimer = undefined
            }
          }, revealMs)
        }

        if (!isOpened) {
          scheduleIdleDestroy()
        }
      } finally {
        if (seq === loadSeq) {
          inFlightLoad = null
          isSwitching = false
          switchingModelId = null
          if (
            transformPhase === 'entering' ||
            transformPhase === 'loading'
          ) {
            transformPhase = 'idle'
          }
        }
      }
    })()

    inFlightLoad = task
    return task
  }

  function switchModel(targetId: Live2DModelId) {
    if (isSwitching || targetId === currentModelId) return
    cancelPendingTap()
    try {
      localStorage.setItem(MODEL_STORAGE_KEY, targetId)
    } catch {
      // Ignore storage errors
    }
    void loadModel(targetId, { force: true, animateTransform: true }).then(
      () => {
        if (isOpened && isReady && currentModelId === targetId) {
          showSpeech(messages.models[targetId].greet)
        }
      }
    )
  }

  function cycleModel() {
    if (isSwitching) return
    const idx = LIVE2D_MODELS.findIndex((m) => m.id === currentModelId)
    const next = LIVE2D_MODELS[(idx + 1) % LIVE2D_MODELS.length]
    switchModel(next.id)
  }

  function toggleWidget() {
    const next = !isOpened
    isOpened = next
    try {
      localStorage.setItem(OPENED_STORAGE_KEY, String(next))
    } catch {
      // Ignore storage errors in restricted browsing modes
    }

    if (next) {
      clearTimeout(destroyTimer)
      destroyTimer = undefined
      void loadModel(currentModelId).then(() => {
        if (isOpened && isReady) {
          showSpeech(messages.speech.welcomeBack)
        }
      })
    } else {
      stopVoice()
      cancelPendingTap()
      clearTransformState()
      isPanelOpen = false
      clearTimeout(speechTimer)
      speechText = null
      scheduleIdleDestroy()
    }
  }

  function markUiPointerDown() {
    lastUiPointerDownAt = performance.now()
  }

  function handleDocumentPointerDown(event: PointerEvent) {
    if (!isPanelOpen || !controlsEl) return
    if (!controlsEl.contains(event.target as Node)) {
      isPanelOpen = false
    }
  }

  function handleDocumentKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape' && isPanelOpen) {
      isPanelOpen = false
    }
  }

  function handleContextLost(event: Event) {
    event.preventDefault()
    stopVoice()
    isReady = false
  }

  function handleContextRestored() {
    if (isOpened) {
      void loadModel(currentModelId, { force: true })
    }
  }

  function handleVisibilityChange() {
    if (document.hidden) {
      stopVoice()
      return
    }
    if (isOpened && !isReady && !inFlightLoad) {
      void loadModel(currentModelId)
    }
  }

  function handleRainToggle(event: Event) {
    const detail = (
      event as CustomEvent<{ enabled?: boolean; userAction?: boolean }>
    ).detail
    if (!detail?.userAction || !isOpened || !isReady || isSwitching) return
    if (detail.enabled) {
      showSpeech(messages.speech.rainEnabled)
    } else {
      showSpeech(messages.speech.rainDisabled)
    }
  }

  function handleThemeToggle(event: Event) {
    const detail = (
      event as CustomEvent<{ dark?: boolean; userAction?: boolean }>
    ).detail
    if (!detail?.userAction || !isOpened || !isReady || isSwitching) return
    if (detail.dark) {
      const calmExpr = findExpressionByCodes(['000', '030', '011'])
      if (calmExpr) applyExpression(calmExpr)
      showSpeech(messages.speech.darkModeEnabled)
    } else {
      const brightExpr = findExpressionByCodes(['011', '000'])
      if (brightExpr) applyExpression(brightExpr)
      showSpeech(messages.speech.darkModeDisabled)
    }
  }

  onMount(() => {
    let savedOpened: string | null = null
    let savedModel: string | null = null
    let savedVoiceEnabled: string | null = null
    try {
      savedOpened = localStorage.getItem(OPENED_STORAGE_KEY)
      savedModel = localStorage.getItem(MODEL_STORAGE_KEY)
      savedVoiceEnabled = localStorage.getItem(VOICE_ENABLED_STORAGE_KEY)
    } catch {
      savedOpened = null
      savedModel = null
      savedVoiceEnabled = null
    }

    if (isLive2DModelId(savedModel)) {
      currentModelId = savedModel
    }

    if (savedVoiceEnabled !== null) {
      isVoiceEnabled = savedVoiceEnabled === 'true'
    }

    voiceController = new Live2DVoiceController({
      muted: !isVoiceEnabled
    })

    const isMobile =
      window.matchMedia('(max-width: 768px)').matches ||
      /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)

    const shouldOpen =
      savedOpened !== null ? savedOpened === 'true' : !isMobile

    canvas.addEventListener('webglcontextlost', handleContextLost)
    canvas.addEventListener('webglcontextrestored', handleContextRestored)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    document.addEventListener('pointerdown', handleDocumentPointerDown)
    document.addEventListener('keydown', handleDocumentKeyDown)
    window.addEventListener('autumn-rain:toggle', handleRainToggle)
    window.addEventListener('theme:toggle', handleThemeToggle)

    if (shouldOpen) {
      isOpened = true
      void loadModel(currentModelId).then(() => {
        if (!isOpened || !isReady) return
        let greeted = false
        try {
          greeted = sessionStorage.getItem(GREETED_SESSION_KEY) === 'true'
          if (!greeted) {
            sessionStorage.setItem(GREETED_SESSION_KEY, 'true')
          }
        } catch {
          greeted = false
        }
        if (!greeted) {
          showSpeech(getTimeGreeting(), { allowAudio: false })
        }
      })
    }

    return () => {
      canvas?.removeEventListener('webglcontextlost', handleContextLost)
      canvas?.removeEventListener('webglcontextrestored', handleContextRestored)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      document.removeEventListener('pointerdown', handleDocumentPointerDown)
      document.removeEventListener('keydown', handleDocumentKeyDown)
      window.removeEventListener('autumn-rain:toggle', handleRainToggle)
      window.removeEventListener('theme:toggle', handleThemeToggle)
    }
  })

  onDestroy(() => {
    destroyed = true
    clearTimeout(destroyTimer)
    clearTimeout(speechTimer)
    cancelPendingTap()
    clearTransformState()
    destroyTimer = undefined
    speechTimer = undefined
    voiceController?.destroy()
    voiceController = null
    activeVoiceId = null
    l2d?.destroy()
    l2d = null
    isReady = false
  })
</script>

<div
  id="live2d-widget"
  aria-hidden={!isVisible}
  class={[
    'fixed left-0 bottom-0 w-80 h-112 z-40 pointer-events-none transition-transform duration-700 ease-out will-change-transform',
    translateYClass
  ]}
>
  {#if isVisible && speechText}
    <div
      role="status"
      aria-live="polite"
      transition:fly={{ y: 4, duration: 180 }}
      class="absolute left-6 bottom-[calc(100%-0.5rem)] max-w-68 bg-surface border border-line border-l-2 border-l-accent px-3 py-2 rounded-sm text-xs leading-relaxed text-ink"
    >
      <div class="flex items-start gap-1.5">
        {#if activeVoiceId}
          <span
            class="voice-bars inline-flex items-end gap-0.5 h-3 shrink-0 mt-0.5 text-accent"
            aria-hidden="true"
          >
            <span class="voice-bar"></span>
            <span class="voice-bar"></span>
            <span class="voice-bar"></span>
          </span>
        {:else}
          <svg
            class="w-3 h-3 text-accent shrink-0 mt-0.5"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path
              d="M12 2.2l1.6 4.6 3.5-1.5-1.1 3.7 4.2.5-3.1 2.8 1.5 2.4-4.2-.6-.6 3.2-1.8-.3v4.8h-1.2V17l-1.8.3-.6-3.2-4.2.6 1.5-2.4L2.6 9.5l4.2-.5-1.1-3.7 3.5 1.5L10.8 2.2h1.2z"
            />
          </svg>
        {/if}
        <span>{speechText}</span>
      </div>
    </div>
  {/if}

  <canvas
    bind:this={canvas}
    id="live2d-container"
    class={[
      'w-full h-full live2d-canvas',
      (transformPhase === 'entering' || transformPhase === 'loading') &&
        'is-transform-hidden',
      transformPhase === 'revealing' && 'is-transform-revealing'
    ]}
  ></canvas>

  {#if transformPhase !== 'idle'}
    <div
      aria-hidden="true"
      class={[
        'magic-stage absolute inset-0 pointer-events-none flex items-center justify-center',
        `phase-${transformPhase}`
      ]}
    >
      <div class="magic-aura"></div>

      <svg
        class="magic-circle"
        viewBox="0 0 240 240"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <radialGradient id="homura-gem-grad" cx="46%" cy="46%" r="58%">
            <stop offset="0%" stop-color="#f8b8ee" />
            <stop offset="42%" stop-color="#d65ac6" />
            <stop offset="78%" stop-color="#962a8f" />
            <stop offset="100%" stop-color="#581257" />
          </radialGradient>
          <linearGradient
            id="homura-gold-grad"
            x1="0%"
            y1="0%"
            x2="100%"
            y2="100%"
          >
            <stop offset="0%" stop-color="#ece0a6" />
            <stop offset="35%" stop-color="#c3b36e" />
            <stop offset="70%" stop-color="#8f8043" />
            <stop offset="100%" stop-color="#d8ca89" />
          </linearGradient>
        </defs>

        <!-- 外圈时间刻度与魔法环（顺时针旋转） -->
        <g class="magic-ring-cw">
          <circle
            cx="120"
            cy="120"
            r="102"
            stroke="currentColor"
            stroke-width="1.2"
            stroke-opacity="0.72"
          />
          <circle
            cx="120"
            cy="120"
            r="94"
            stroke="currentColor"
            stroke-width="0.9"
            stroke-opacity="0.45"
          />
          <circle
            cx="120"
            cy="120"
            r="85"
            stroke="currentColor"
            stroke-width="1.2"
            stroke-dasharray="3 6"
            stroke-opacity="0.82"
          />
          {#each Array.from({ length: 12 }, (_, i) => i * 30) as deg (deg)}
            <line
              x1="120"
              y1="20"
              x2="120"
              y2={deg % 90 === 0 ? '30' : '26'}
              stroke="currentColor"
              stroke-width={deg % 90 === 0 ? '1.6' : '1'}
              stroke-opacity={deg % 90 === 0 ? '0.9' : '0.6'}
              transform={`rotate(${deg} 120 120)`}
            />
          {/each}
        </g>

        <!-- 内圈八芒星阵（逆时针旋转） -->
        <g class="magic-ring-ccw">
          <rect
            x="68"
            y="68"
            width="104"
            height="104"
            stroke="currentColor"
            stroke-width="1.1"
            stroke-opacity="0.65"
          />
          <rect
            x="68"
            y="68"
            width="104"
            height="104"
            stroke="currentColor"
            stroke-width="1.1"
            stroke-opacity="0.65"
            transform="rotate(45 120 120)"
          />
          <circle
            cx="120"
            cy="120"
            r="52"
            stroke="currentColor"
            stroke-width="1"
            stroke-dasharray="2 5"
            stroke-opacity="0.75"
          />
          {#each [0, 90, 180, 270] as deg (deg)}
            <polygon
              points="120,42 124,48 120,54 116,48"
              fill="currentColor"
              fill-opacity="0.85"
              transform={`rotate(${deg} 120 120)`}
            />
          {/each}
        </g>

        <!-- 中央晓美焰菱形灵魂宝石 -->
        <g class="magic-soul-gem">
          <!-- 底部交叉外展双足 -->
          <path
            d="M123.5 132 C119 142 111 151 100 151.5"
            stroke="url(#homura-gold-grad)"
            stroke-width="3.6"
            stroke-linecap="round"
            fill="none"
          />
          <path
            d="M116.5 132 C121 142 129 151 140 151.5"
            stroke="url(#homura-gold-grad)"
            stroke-width="3.6"
            stroke-linecap="round"
            fill="none"
          />
          <circle cx="99" cy="150" r="2.3" fill="url(#homura-gold-grad)" />
          <circle cx="141" cy="150" r="2.3" fill="url(#homura-gold-grad)" />

          <!-- 古铜金色菱形外框与左右圆点装饰 -->
          <path
            d="M120 92 Q127.5 106 140.5 114 Q127.5 122 120 139 Q112.5 122 99.5 114 Q112.5 106 120 92 Z"
            fill="url(#homura-gold-grad)"
            stroke="#6e612e"
            stroke-width="0.8"
            stroke-linejoin="round"
          />
          <circle cx="99" cy="114" r="2.2" fill="url(#homura-gold-grad)" />
          <circle cx="141" cy="114" r="2.2" fill="url(#homura-gold-grad)" />

          <!-- 顶部小圆框与椭圆副宝石 -->
          <circle
            cx="120"
            cy="87.5"
            r="4.7"
            fill="url(#homura-gold-grad)"
            stroke="#6e612e"
            stroke-width="0.7"
          />
          <ellipse
            cx="120"
            cy="87.5"
            rx="2.3"
            ry="3.1"
            fill="url(#homura-gem-grad)"
            stroke="#4b0f4a"
            stroke-width="0.6"
          />
          <ellipse
            cx="119.3"
            cy="86.4"
            rx="0.8"
            ry="1.1"
            fill="#ffffff"
            fill-opacity="0.55"
          />

          <!-- 主体凹边菱形紫宝石与四切面高光 -->
          <path
            d="M120 95.5 Q126.5 107 137 114 Q126.5 121 120 135 Q113.5 121 103 114 Q113.5 107 120 95.5 Z"
            fill="url(#homura-gem-grad)"
            stroke="#470e46"
            stroke-width="1"
            stroke-linejoin="round"
          />
          <path
            d="M120 95.5 Q113.5 107 103 114 L120 114 Z"
            fill="#ffffff"
            fill-opacity="0.24"
          />
          <path
            d="M120 95.5 Q126.5 107 137 114 L120 114 Z"
            fill="#ffd8f7"
            fill-opacity="0.12"
          />
          <path
            d="M137 114 Q126.5 121 120 135 L120 114 Z"
            fill="#380938"
            fill-opacity="0.24"
          />
          <path
            d="M120 95.5 L120 135 M103 114 L137 114"
            stroke="#ffe8fb"
            stroke-opacity="0.35"
            stroke-width="0.6"
          />
          <path
            d="M120 107.5 L124.8 114 L120 120.5 L115.2 114 Z"
            fill="#ffffff"
            fill-opacity="0.24"
          />
        </g>
      </svg>

      {#if transformPhase === 'revealing'}
        <div class="magic-burst"></div>
      {/if}

      {#each SPARKLES as star, idx (idx)}
        <svg
          class="magic-sparkle"
          style={`left:${star.x}%;top:${star.y}%;width:${star.size}px;height:${star.size}px;--delay:${star.delay}ms;--dx:${star.dx}px;--dy:${star.dy}px;`}
          viewBox="0 0 24 24"
          fill="currentColor"
        >
          <path
            d="M12 1.5 L14.4 9.6 L22.5 12 L14.4 14.4 L12 22.5 L9.6 14.4 L1.5 12 L9.6 9.6 Z"
          />
        </svg>
      {/each}
    </div>
  {/if}
</div>

<div
  bind:this={controlsEl}
  onpointerdown={markUiPointerDown}
  class="fixed bottom-4 left-4 z-50 flex items-center gap-1.5"
>
  {#if isOpened && isReady && isPanelOpen}
    <div
      role="dialog"
      aria-label={messages.toolbar.panelOpen.ariaLabel}
      class="absolute bottom-full left-0 mb-2 w-72 bg-surface border border-line rounded-sm p-2.5 text-xs text-ink"
    >
      <div class="flex items-center justify-between border-b border-line pb-1.5 mb-2">
        <div class="flex items-center gap-1" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'expressions'}
            onclick={() => (activeTab = 'expressions')}
            class={[
              'px-2 py-0.5 rounded-sm cursor-pointer transition-colors',
              activeTab === 'expressions'
                ? 'bg-accent-soft text-accent font-medium'
                : 'text-ink-soft hover:text-accent'
            ]}
          >
            {messages.panel.tabs.expressions}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'motions'}
            onclick={() => (activeTab = 'motions')}
            class={[
              'px-2 py-0.5 rounded-sm cursor-pointer transition-colors',
              activeTab === 'motions'
                ? 'bg-accent-soft text-accent font-medium'
                : 'text-ink-soft hover:text-accent'
            ]}
          >
            {messages.panel.tabs.motions}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'outfits'}
            onclick={() => (activeTab = 'outfits')}
            class={[
              'px-2 py-0.5 rounded-sm cursor-pointer transition-colors',
              activeTab === 'outfits'
                ? 'bg-accent-soft text-accent font-medium'
                : 'text-ink-soft hover:text-accent'
            ]}
          >
            {messages.panel.tabs.outfits}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'voices'}
            onclick={() => (activeTab = 'voices')}
            class={[
              'px-2 py-0.5 rounded-sm cursor-pointer transition-colors',
              activeTab === 'voices'
                ? 'bg-accent-soft text-accent font-medium'
                : 'text-ink-soft hover:text-accent'
            ]}
          >
            {messages.panel.tabs.voices}
          </button>
        </div>

        {#if activeTab === 'expressions'}
          <button
            type="button"
            disabled={isSwitching || expressions.length === 0}
            onclick={() => applyExpression()}
            class="px-1.5 py-0.5 text-[11px] text-ink-muted hover:text-accent cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            {messages.panel.random}
          </button>
        {:else if activeTab === 'motions'}
          <button
            type="button"
            disabled={isSwitching || motions.length === 0}
            onclick={() => applyMotion(undefined, 3)}
            class="px-1.5 py-0.5 text-[11px] text-ink-muted hover:text-accent cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            {messages.panel.random}
          </button>
        {:else if activeTab === 'voices'}
          {#if activeVoiceId}
            <button
              type="button"
              onclick={stopVoice}
              class="px-1.5 py-0.5 text-[11px] text-accent hover:opacity-80 cursor-pointer transition-opacity"
            >
              {messages.panel.stop}
            </button>
          {:else}
            <button
              type="button"
              disabled={isSwitching || messages.voices.length === 0}
              onclick={playRandomVoiceClip}
              class="px-1.5 py-0.5 text-[11px] text-ink-muted hover:text-accent cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              {messages.panel.random}
            </button>
          {/if}
        {/if}
      </div>

      {#if activeTab === 'expressions'}
        {#if expressions.length > 0}
          <div class="grid grid-cols-3 gap-1 max-h-40 overflow-y-auto">
            {#each expressions as exprId (exprId)}
              <button
                type="button"
                disabled={isSwitching}
                onclick={() => applyExpression(exprId)}
                class={[
                  'px-2 py-1 rounded-sm border text-center truncate cursor-pointer transition-colors disabled:opacity-40',
                  activeExpression === exprId
                    ? 'border-accent-line bg-accent-soft text-accent'
                    : 'border-line bg-page/50 text-ink-soft hover:border-accent hover:text-accent'
                ]}
              >
                {getExpressionLabel(exprId, messages)}
              </button>
            {/each}
          </div>
        {:else}
          <p class="py-2 text-center text-ink-muted">{messages.panel.empty}</p>
        {/if}
      {:else if activeTab === 'motions'}
        {#if motions.length > 0}
          <div class="grid grid-cols-3 gap-1 max-h-40 overflow-y-auto">
            {#each motions as item (item.key)}
              <button
                type="button"
                disabled={isSwitching}
                onclick={() => applyMotion(item, 3)}
                class={[
                  'px-2 py-1 rounded-sm border text-center truncate cursor-pointer transition-colors disabled:opacity-40',
                  activeMotionKey === item.key
                    ? 'border-accent-line bg-accent-soft text-accent'
                    : 'border-line bg-page/50 text-ink-soft hover:border-accent hover:text-accent'
                ]}
              >
                {getMotionLabel(item.file, item.index, messages)}
              </button>
            {/each}
          </div>
        {:else}
          <p class="py-2 text-center text-ink-muted">{messages.panel.empty}</p>
        {/if}
      {:else if activeTab === 'outfits'}
        <div class="flex flex-col gap-1">
          {#each LIVE2D_MODELS as model (model.id)}
            {@const isActive = currentModelId === model.id}
            <button
              type="button"
              disabled={isSwitching}
              onclick={() => switchModel(model.id)}
              class={[
                'w-full px-2.5 py-1.5 rounded-sm border flex items-center justify-between cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
                isActive
                  ? 'border-accent-line bg-accent-soft text-accent'
                  : 'border-line bg-page/50 text-ink-soft hover:border-accent hover:text-accent'
              ]}
            >
              <span class="truncate">{messages.models[model.id].name}</span>
              {#if isSwitching && switchingModelId === model.id}
                <span class="text-[11px] text-ink-muted shrink-0 ml-2">
                  {messages.panel.loading}
                </span>
              {:else if isActive}
                <span class="w-1.5 h-1.5 rounded-full bg-accent shrink-0 ml-2"
                ></span>
              {/if}
            </button>
          {/each}
        </div>
      {:else}
        {#if messages.voices.length > 0}
          <div class="flex flex-col gap-1 max-h-48 overflow-y-auto">
            {#each messages.voices as clip (clip.id)}
              {@const isPlaying = activeVoiceId === clip.id}
              <button
                type="button"
                disabled={isSwitching}
                onclick={() => playVoiceClip(clip)}
                title={clip.subtitleJa ?? clip.text}
                class={[
                  'w-full px-2.5 py-1.5 rounded-sm border flex items-center justify-between gap-2 text-left cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
                  isPlaying
                    ? 'border-accent-line bg-accent-soft text-accent'
                    : 'border-line bg-page/50 text-ink-soft hover:border-accent hover:text-accent'
                ]}
              >
                <span class="truncate">{clip.title}</span>
                {#if isPlaying}
                  <span
                    class="voice-bars inline-flex items-end gap-0.5 h-3 shrink-0 text-accent"
                    aria-hidden="true"
                  >
                    <span class="voice-bar"></span>
                    <span class="voice-bar"></span>
                    <span class="voice-bar"></span>
                  </span>
                {:else}
                  <svg
                    class="w-3 h-3 shrink-0 opacity-65"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M8 5.5v13l10.5-6.5L8 5.5Z" />
                  </svg>
                {/if}
              </button>
            {/each}
          </div>
        {:else}
          <p class="py-2 text-center text-ink-muted">{messages.panel.empty}</p>
        {/if}
      {/if}
    </div>
  {/if}

  <button
    type="button"
    class="bg-surface text-ink-soft border border-line hover:border-accent hover:text-accent px-2.5 py-1.5 rounded-sm cursor-pointer inline-flex items-center gap-1.5 text-xs tracking-wider transition-colors"
    onclick={toggleWidget}
    aria-label={toggleCopy.ariaLabel}
    aria-expanded={isOpened}
    title={toggleCopy.title}
  >
    <svg
      class="w-3.5 h-3.5 text-accent shrink-0"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path
        d="M12 2.2l1.6 4.6 3.5-1.5-1.1 3.7 4.2.5-3.1 2.8 1.5 2.4-4.2-.6-.6 3.2-1.8-.3v4.8h-1.2V17l-1.8.3-.6-3.2-4.2.6 1.5-2.4L2.6 9.5l4.2-.5-1.1-3.7 3.5 1.5L10.8 2.2h1.2z"
      />
    </svg>
    <span class="hidden sm:inline">{toggleCopy.label}</span>
  </button>

  {#if isOpened && isReady}
    <div
      class="inline-flex items-center bg-surface border border-line rounded-sm divide-x divide-line"
    >
      <button
        type="button"
        disabled={isSwitching || expressions.length === 0}
        onclick={() => applyExpression()}
        aria-label={messages.toolbar.expression.ariaLabel}
        title={messages.toolbar.expression.title}
        class="p-1.5 text-ink-soft hover:text-accent hover:bg-subtle cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
      >
        <svg
          class="w-3.5 h-3.5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.75"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M9 10h.01M15 10h.01" />
          <path d="M8.5 14.5a4 4 0 0 0 7 0" />
        </svg>
      </button>

      <button
        type="button"
        disabled={isSwitching || motions.length === 0}
        onclick={() => applyMotion(undefined, 3)}
        aria-label={messages.toolbar.motion.ariaLabel}
        title={messages.toolbar.motion.title}
        class="p-1.5 text-ink-soft hover:text-accent hover:bg-subtle cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
      >
        <svg
          class="w-3.5 h-3.5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.75"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path
            d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"
          />
          <path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z" />
        </svg>
      </button>

      <button
        type="button"
        disabled={isSwitching}
        onclick={cycleModel}
        aria-label={messages.toolbar.switchOutfit.ariaLabel}
        title={`${messages.toolbar.switchOutfit.title} · ${messages.models[currentModelId].shortName}`}
        class="p-1.5 text-ink-soft hover:text-accent hover:bg-subtle cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
      >
        <svg
          class="w-3.5 h-3.5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.75"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M8.5 4h7l4.5 3.5-2.5 3.5-2.5-1.5V20h-6V9.5L6.5 11 4 7.5 8.5 4Z" />
          <path d="M9.5 4a2.5 2.5 0 0 0 5 0" />
        </svg>
      </button>

      <button
        type="button"
        onclick={toggleVoice}
        aria-label={voiceToggleCopy.ariaLabel}
        aria-pressed={isVoiceEnabled}
        title={voiceToggleCopy.title}
        class={[
          'p-1.5 cursor-pointer transition-colors',
          activeVoiceId
            ? 'bg-accent-soft text-accent'
            : isVoiceEnabled
              ? 'text-ink-soft hover:text-accent hover:bg-subtle'
              : 'text-ink-muted hover:text-accent hover:bg-subtle'
        ]}
      >
        {#if isVoiceEnabled}
          <svg
            class="w-3.5 h-3.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.75"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M11 5 6 9H3v6h3l5 4V5Z" />
            <path d="M15.5 8.5a5 5 0 0 1 0 7" />
            <path d="M18.5 5.5a9 9 0 0 1 0 13" />
          </svg>
        {:else}
          <svg
            class="w-3.5 h-3.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.75"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M11 5 6 9H3v6h3l5 4V5Z" />
            <path d="m16 9 5 6" />
            <path d="m21 9-5 6" />
          </svg>
        {/if}
      </button>

      <button
        type="button"
        onclick={() => (isPanelOpen = !isPanelOpen)}
        aria-label={panelToggleCopy.ariaLabel}
        aria-expanded={isPanelOpen}
        title={panelToggleCopy.title}
        class={[
          'p-1.5 cursor-pointer transition-colors',
          isPanelOpen
            ? 'bg-accent-soft text-accent'
            : 'text-ink-soft hover:text-accent hover:bg-subtle'
        ]}
      >
        <svg
          class="w-3.5 h-3.5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.75"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <line x1="4" y1="7" x2="20" y2="7" />
          <circle cx="9" cy="7" r="2" fill="currentColor" />
          <line x1="4" y1="12" x2="20" y2="12" />
          <circle cx="15" cy="12" r="2" fill="currentColor" />
          <line x1="4" y1="17" x2="20" y2="17" />
          <circle cx="10" cy="17" r="2" fill="currentColor" />
        </svg>
      </button>
    </div>
  {/if}
</div>


<style>
  .live2d-canvas {
    transition:
      opacity 260ms ease-out,
      transform 340ms cubic-bezier(0.22, 1, 0.36, 1),
      filter 300ms ease-out;
    will-change: opacity, transform, filter;
  }

  .live2d-canvas.is-transform-hidden {
    opacity: 0;
    transform: scale(0.95);
    filter: brightness(1.35) blur(3px);
  }

  .live2d-canvas.is-transform-revealing {
    opacity: 1;
    transform: scale(1);
    filter: brightness(1) blur(0);
    transition-duration: 420ms;
  }

  .magic-stage {
    --magic-primary: #7c4db8;
    --magic-glow: rgba(139, 92, 206, 0.34);
    --magic-soft: rgba(169, 130, 230, 0.16);
    --magic-sparkle: #9b6ee0;
    color: var(--magic-primary);
    transform: translateY(10px);
  }

  :global(:root[data-mode='dark']) .magic-stage {
    --magic-primary: #cba8f8;
    --magic-glow: rgba(196, 158, 248, 0.42);
    --magic-soft: rgba(154, 108, 224, 0.18);
    --magic-sparkle: #efe2ff;
  }

  .magic-aura {
    position: absolute;
    width: 240px;
    height: 240px;
    border-radius: 9999px;
    background: radial-gradient(
      circle,
      var(--magic-glow) 0%,
      var(--magic-soft) 46%,
      transparent 72%
    );
    animation: magic-aura-in 260ms ease-out forwards;
  }

  .phase-loading .magic-aura {
    animation: magic-aura-pulse 1.1s ease-in-out infinite;
  }

  .phase-revealing .magic-aura {
    animation: magic-aura-out 460ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
  }

  .magic-circle {
    width: 216px;
    height: 216px;
    filter: drop-shadow(0 0 10px var(--magic-glow));
    transform-origin: center;
    animation: magic-circle-in 260ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }

  .phase-revealing .magic-circle {
    animation: magic-circle-out 440ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
  }

  .magic-ring-cw {
    transform-origin: 120px 120px;
    animation: magic-spin-cw 4.2s linear infinite;
  }

  .magic-ring-ccw {
    transform-origin: 120px 120px;
    animation: magic-spin-ccw 3.1s linear infinite;
  }

  .magic-soul-gem {
    transform-origin: 120px 120px;
    filter: drop-shadow(0 0 8px var(--magic-glow));
    animation: magic-gem-pulse 900ms ease-in-out infinite;
  }

  .magic-burst {
    position: absolute;
    width: 170px;
    height: 170px;
    border-radius: 9999px;
    border: 2px solid var(--magic-primary);
    box-shadow:
      0 0 22px var(--magic-glow),
      inset 0 0 18px var(--magic-glow);
    animation: magic-burst-ring 460ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
  }

  .magic-sparkle {
    position: absolute;
    color: var(--magic-sparkle);
    filter: drop-shadow(0 0 6px var(--magic-glow));
    opacity: 0;
    animation: magic-sparkle-twinkle 620ms ease-in-out var(--delay) infinite;
  }

  .phase-revealing .magic-sparkle {
    animation: magic-sparkle-scatter 460ms cubic-bezier(0.16, 1, 0.3, 1)
      var(--delay) forwards;
  }

  @keyframes magic-spin-cw {
    from {
      transform: rotate(0deg);
    }
    to {
      transform: rotate(360deg);
    }
  }

  @keyframes magic-spin-ccw {
    from {
      transform: rotate(360deg);
    }
    to {
      transform: rotate(0deg);
    }
  }

  @keyframes magic-aura-in {
    from {
      opacity: 0;
      transform: scale(0.55);
    }
    to {
      opacity: 1;
      transform: scale(1);
    }
  }

  @keyframes magic-aura-pulse {
    0%,
    100% {
      opacity: 0.85;
      transform: scale(0.96);
    }
    50% {
      opacity: 1;
      transform: scale(1.06);
    }
  }

  @keyframes magic-aura-out {
    from {
      opacity: 1;
      transform: scale(1);
    }
    to {
      opacity: 0;
      transform: scale(1.55);
    }
  }

  @keyframes magic-circle-in {
    from {
      opacity: 0;
      transform: scale(0.5) rotate(-25deg);
    }
    to {
      opacity: 1;
      transform: scale(1) rotate(0deg);
    }
  }

  @keyframes magic-circle-out {
    from {
      opacity: 1;
      transform: scale(1) rotate(0deg);
    }
    to {
      opacity: 0;
      transform: scale(1.32) rotate(22deg);
    }
  }

  @keyframes magic-gem-pulse {
    0%,
    100% {
      transform: scale(0.94);
      opacity: 0.9;
    }
    50% {
      transform: scale(1.08);
      opacity: 1;
    }
  }

  @keyframes magic-burst-ring {
    from {
      opacity: 0.9;
      transform: scale(0.45);
    }
    to {
      opacity: 0;
      transform: scale(1.55);
    }
  }

  @keyframes magic-sparkle-twinkle {
    0%,
    100% {
      opacity: 0.15;
      transform: scale(0.6) rotate(0deg);
    }
    50% {
      opacity: 0.95;
      transform: scale(1.15) rotate(45deg);
    }
  }

  @keyframes magic-sparkle-scatter {
    from {
      opacity: 0.95;
      transform: translate(0, 0) scale(1) rotate(0deg);
    }
    to {
      opacity: 0;
      transform: translate(var(--dx), var(--dy)) scale(0.35) rotate(90deg);
    }
  }

  .voice-bar {
    width: 2px;
    height: 100%;
    border-radius: 1px;
    background-color: currentColor;
    transform-origin: bottom;
    animation: voice-bar-bounce 640ms ease-in-out infinite;
  }

  .voice-bar:nth-child(1) {
    animation-delay: 0ms;
  }

  .voice-bar:nth-child(2) {
    animation-delay: 180ms;
  }

  .voice-bar:nth-child(3) {
    animation-delay: 320ms;
  }

  @keyframes voice-bar-bounce {
    0%,
    100% {
      transform: scaleY(0.3);
    }
    50% {
      transform: scaleY(1);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .voice-bar {
      animation: none;
      transform: scaleY(0.75);
    }

    .live2d-canvas,
    .live2d-canvas.is-transform-hidden,
    .live2d-canvas.is-transform-revealing {
      transform: none;
      filter: none;
      transition: opacity 140ms ease-out;
    }

    .magic-ring-cw,
    .magic-ring-ccw,
    .magic-soul-gem,
    .magic-aura,
    .magic-circle,
    .magic-burst,
    .magic-sparkle {
      animation: none;
    }

    .magic-sparkle,
    .magic-burst {
      display: none;
    }
  }
</style>
