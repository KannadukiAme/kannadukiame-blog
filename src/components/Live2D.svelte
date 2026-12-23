<script lang="ts">
  import type { L2D } from 'l2d'
  import { onDestroy, onMount } from 'svelte'

  const MODEL_PATH = '/models/101750/model.model3.json'
  const STORAGE_KEY = 'live2d-opened'
  const IDLE_DESTROY_DELAY_MS = 30_000
  const BUBBLE_DURATION_MS = 4_500

  const TAP_LINES = [
    '神无月的细雨，正适合静静读一会儿故事呢。',
    '檐下又落了一片红叶，茶还温着哦。',
    '雨声淅淅沥沥的，慢慢看就好。',
    '别光顾着戳我啦，文章也要好好读哦～',
    '秋风微凉，记得多添一件衣裳呀。',
    '希望よりも熱く、絶望よりも深いもの…！'
  ]

  let canvas: HTMLCanvasElement
  let l2d: L2D | null = null
  let isOpened = $state(false)
  let isReady = $state(false)
  let speechText = $state<string | null>(null)
  let destroyed = false
  let inFlightLoad: Promise<void> | null = null
  let destroyTimer: ReturnType<typeof setTimeout> | undefined
  let speechTimer: ReturnType<typeof setTimeout> | undefined
  let lastLineIndex = -1

  let isVisible = $derived(isOpened && isReady)
  let translateYClass = $derived(isVisible ? 'translate-y-0' : 'translate-y-full')

  function showSpeech(text: string) {
    if (!isOpened) return
    speechText = text
    clearTimeout(speechTimer)
    speechTimer = setTimeout(() => {
      speechText = null
      speechTimer = undefined
    }, BUBBLE_DURATION_MS)
  }

  function showRandomTapLine() {
    let idx = Math.floor(Math.random() * TAP_LINES.length)
    if (idx === lastLineIndex && TAP_LINES.length > 1) {
      idx = (idx + 1) % TAP_LINES.length
    }
    lastLineIndex = idx
    showSpeech(TAP_LINES[idx])
  }

  function nextFrame() {
    return new Promise<void>((resolve) => {
      requestAnimationFrame(() => resolve())
    })
  }

  function releaseModel() {
    clearTimeout(destroyTimer)
    destroyTimer = undefined
    if (l2d && isReady) {
      l2d.destroy()
      isReady = false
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

  function ensureLoaded(): Promise<void> {
    if (!canvas || destroyed || isReady) return Promise.resolve()
    if (inFlightLoad) return inFlightLoad

    inFlightLoad = (async () => {
      try {
        const { init } = await import('l2d')
        if (destroyed || !canvas) return

        if (!l2d) {
          l2d = init(canvas)
          if (!l2d) return

          const pendingAreas = new Set<string>()
          let tapScheduled = false

          l2d.on('tap', (areaName: string) => {
            if (!isOpened || !isReady) return
            pendingAreas.add(areaName)
            if (tapScheduled) return
            tapScheduled = true

            queueMicrotask(() => {
              tapScheduled = false
              const areas = Array.from(pendingAreas)
              pendingAreas.clear()
              if (!l2d || !isOpened || !isReady) return

              if (areas.includes('head')) {
                l2d.setExpression()
                showRandomTapLine()
              } else if (areas.includes('body')) {
                l2d.playMotion('Motion', undefined, 3)
                showRandomTapLine()
              }
            })
          })
        }

        await l2d.load({
          path: MODEL_PATH,
          scale: 1,
          position: [0, 0],
          logLevel: 'error'
        })

        if (destroyed) {
          l2d.destroy()
          isReady = false
          return
        }

        l2d.playMotion('Motion', undefined, 2)
        l2d.setExpression()
        await nextFrame()

        if (destroyed) {
          l2d.destroy()
          isReady = false
          return
        }

        isReady = true

        if (!isOpened) {
          scheduleIdleDestroy()
        }
      } finally {
        inFlightLoad = null
      }
    })()

    return inFlightLoad
  }

  function toggleWidget() {
    const next = !isOpened
    isOpened = next
    try {
      localStorage.setItem(STORAGE_KEY, String(next))
    } catch {
      // Ignore storage errors in restricted browsing modes
    }

    if (next) {
      clearTimeout(destroyTimer)
      destroyTimer = undefined
      void ensureLoaded().then(() => {
        if (isOpened && isReady) {
          showSpeech('欢迎回来，今天也一起听秋雨吧。')
        }
      })
    } else {
      clearTimeout(speechTimer)
      speechText = null
      scheduleIdleDestroy()
    }
  }

  function handleContextLost(event: Event) {
    event.preventDefault()
    isReady = false
  }

  function handleContextRestored() {
    if (isOpened) {
      void ensureLoaded()
    }
  }

  function handleVisibilityChange() {
    if (!document.hidden && isOpened && !isReady && !inFlightLoad) {
      void ensureLoaded()
    }
  }

  function handleRainToggle(event: Event) {
    const detail = (
      event as CustomEvent<{ enabled?: boolean; userAction?: boolean }>
    ).detail
    if (!detail?.userAction || !isOpened || !isReady) return
    if (detail.enabled) {
      showSpeech('起风了，秋雨又悄悄落下来了呢。')
    } else {
      showSpeech('挂上晴天娃娃，雨就先停一会儿吧。')
    }
  }

  onMount(() => {
    let saved: string | null = null
    try {
      saved = localStorage.getItem(STORAGE_KEY)
    } catch {
      saved = null
    }

    const isMobile =
      window.matchMedia('(max-width: 768px)').matches ||
      /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)

    const shouldOpen = saved !== null ? saved === 'true' : !isMobile

    canvas.addEventListener('webglcontextlost', handleContextLost)
    canvas.addEventListener('webglcontextrestored', handleContextRestored)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('autumn-rain:toggle', handleRainToggle)

    if (shouldOpen) {
      isOpened = true
      void ensureLoaded()
    }

    return () => {
      canvas?.removeEventListener('webglcontextlost', handleContextLost)
      canvas?.removeEventListener('webglcontextrestored', handleContextRestored)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('autumn-rain:toggle', handleRainToggle)
    }
  })

  onDestroy(() => {
    destroyed = true
    clearTimeout(destroyTimer)
    clearTimeout(speechTimer)
    destroyTimer = undefined
    speechTimer = undefined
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
      class="absolute left-6 -top-7 max-w-60 bg-surface border border-line border-l-2 border-l-accent px-3 py-2 rounded-sm text-xs leading-relaxed text-ink"
    >
      <div class="flex items-start gap-1.5">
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
        <span>{speechText}</span>
      </div>
    </div>
  {/if}

  <canvas bind:this={canvas} id="live2d-container" class="w-full h-full"
  ></canvas>
</div>

<div class="fixed bottom-4 left-4 z-50">
  <button
    type="button"
    class="bg-surface text-ink-soft border border-line hover:border-accent hover:text-accent px-2.5 py-1.5 rounded-sm cursor-pointer inline-flex items-center gap-1.5 text-xs tracking-wider transition-colors"
    onclick={toggleWidget}
    aria-label={isOpened ? '隐藏 Live2D 看板娘' : '显示 Live2D 看板娘'}
    aria-expanded={isOpened}
    title={isOpened ? '收起看板娘' : '唤出看板娘'}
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
    <span class="hidden sm:inline">{isOpened ? '收起' : '看板娘'}</span>
  </button>
</div>
