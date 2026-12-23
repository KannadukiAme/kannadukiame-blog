<script lang="ts">
  import { onDestroy, onMount } from 'svelte'

  const STORAGE_KEY = 'autumnRain'

  interface Raindrop {
    x: number
    y: number
    length: number
    speed: number
    alpha: number
  }

  let canvas: HTMLCanvasElement | null = null
  let enabled = $state(false)
  let rafId: number | null = null
  let drops: Raindrop[] = []
  let strokeColor = 'rgba(102, 114, 126, 0.22)'
  let width = 0
  let height = 0

  function readStrokeColor() {
    const value = getComputedStyle(document.documentElement)
      .getPropertyValue('--rain-color')
      .trim()
    if (value) strokeColor = value
  }

  function createDrops() {
    const count = width < 768 ? 16 : 32
    drops = Array.from({ length: count }, () => ({
      x: Math.random() * (width + 120) - 60,
      y: Math.random() * height,
      length: 14 + Math.random() * 18,
      speed: 2.2 + Math.random() * 2.0,
      alpha: 0.45 + Math.random() * 0.55
    }))
  }

  function resize() {
    if (!canvas) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    width = window.innerWidth
    height = window.innerHeight
    canvas.width = Math.floor(width * dpr)
    canvas.height = Math.floor(height * dpr)
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`

    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    createDrops()
  }

  function clearCanvas() {
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.clearRect(0, 0, width, height)
    }
  }

  function stopLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId)
      rafId = null
    }
  }

  function drawFrame() {
    if (!canvas || !enabled || document.hidden) {
      rafId = null
      return
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.clearRect(0, 0, width, height)
    ctx.strokeStyle = strokeColor
    ctx.lineWidth = 0.85
    ctx.lineCap = 'round'

    // 轻微斜向秋雨角度 (dx/dy ≈ -0.18)
    const slant = -0.18

    for (const drop of drops) {
      ctx.globalAlpha = drop.alpha
      ctx.beginPath()
      ctx.moveTo(drop.x, drop.y)
      ctx.lineTo(drop.x + drop.length * slant, drop.y + drop.length)
      ctx.stroke()

      drop.x += drop.speed * slant
      drop.y += drop.speed

      if (drop.y > height + 24 || drop.x < -80) {
        drop.x = Math.random() * (width + 140)
        drop.y = -drop.length - Math.random() * 40
      }
    }

    ctx.globalAlpha = 1
    rafId = requestAnimationFrame(drawFrame)
  }

  function startLoop() {
    if (!enabled || document.hidden || rafId !== null) return
    readStrokeColor()
    rafId = requestAnimationFrame(drawFrame)
  }

  function applyEnabled(next: boolean) {
    enabled = next
    if (enabled) {
      startLoop()
    } else {
      stopLoop()
      clearCanvas()
    }
    window.dispatchEvent(
      new CustomEvent('autumn-rain:state', { detail: { enabled } })
    )
  }

  onMount(() => {
    resize()
    readStrokeColor()

    let saved: string | null = null
    try {
      saved = localStorage.getItem(STORAGE_KEY)
    } catch {
      saved = null
    }

    const prefersReduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches
    const initial = saved !== null ? saved === 'true' : !prefersReduced
    applyEnabled(initial)

    const onToggle = (e: Event) => {
      const detail = (e as CustomEvent<{ enabled?: boolean }>).detail
      const next =
        typeof detail?.enabled === 'boolean' ? detail.enabled : !enabled
      applyEnabled(next)
    }

    const onVisibility = () => {
      if (document.hidden) {
        stopLoop()
      } else if (enabled) {
        startLoop()
      }
    }

    const themeObserver = new MutationObserver(() => {
      readStrokeColor()
    })
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-mode']
    })

    window.addEventListener('resize', resize)
    window.addEventListener('autumn-rain:toggle', onToggle)
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      stopLoop()
      themeObserver.disconnect()
      window.removeEventListener('resize', resize)
      window.removeEventListener('autumn-rain:toggle', onToggle)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  })

  onDestroy(() => {
    stopLoop()
  })
</script>

<canvas
  bind:this={canvas}
  aria-hidden="true"
  class="fixed inset-0 z-0 pointer-events-none"
></canvas>
