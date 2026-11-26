<script lang="ts">
  import type { L2D } from 'l2d'
  import { onDestroy, onMount } from 'svelte'

  const MODEL_PATH = '/models/101750/model.model3.json'
  const STORAGE_KEY = 'live2d-opened'
  const IDLE_DESTROY_DELAY_MS = 30_000

  let canvas: HTMLCanvasElement
  let l2d: L2D | null = null
  let isOpened = $state(false)
  let isReady = $state(false)
  let destroyed = false
  let inFlightLoad: Promise<void> | null = null
  let destroyTimer: ReturnType<typeof setTimeout> | undefined

  let isVisible = $derived(isOpened && isReady)
  let translateYClass = $derived(isVisible ? 'translate-y-0' : 'translate-y-full')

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
              } else if (areas.includes('body')) {
                l2d.playMotion('Motion', undefined, 3)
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
      void ensureLoaded()
    } else {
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

    if (shouldOpen) {
      isOpened = true
      void ensureLoaded()
    }

    return () => {
      canvas?.removeEventListener('webglcontextlost', handleContextLost)
      canvas?.removeEventListener('webglcontextrestored', handleContextRestored)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  })

  onDestroy(() => {
    destroyed = true
    clearTimeout(destroyTimer)
    destroyTimer = undefined
    l2d?.destroy()
    l2d = null
    isReady = false
  })
</script>

<div
  id="live2d-widget"
  aria-hidden={!isVisible}
  class={[
    'fixed left-0 bottom-0 w-90 h-120 z-50 pointer-events-none transition-transform duration-1000 ease-in-out will-change-transform',
    translateYClass
  ]}
>
  <canvas bind:this={canvas} id="live2d-container" class="w-full h-full"
  ></canvas>
</div>

<div class="fixed bottom-2 left-2 z-100">
  <button
    class="bg-gray-100 dark:bg-gray-800 text-black w-6 h-6 dark:text-white hover:cursor-pointer flex items-center justify-center hover:bg-gray-200 dark:hover:bg-gray-700"
    onclick={toggleWidget}
    aria-label={isOpened ? '隐藏 Live2D 看板娘' : '显示 Live2D 看板娘'}
    aria-expanded={isOpened}
    title={isOpened ? '隐藏看板娘' : '显示看板娘'}
  >
    <span
      class:icon-[material-symbols--close]={isOpened}
      class:icon-[material-symbols--add]={!isOpened}
    ></span>
  </button>
</div>
