<script lang="ts">
  import { onMount } from 'svelte'

  const STORAGE_KEY = 'autumnRain'
  let rainOn = $state(true)
  let mounted = $state(false)

  function toggleRain() {
    const next = !rainOn
    rainOn = next
    try {
      localStorage.setItem(STORAGE_KEY, String(next))
    } catch {
      // Ignore storage errors
    }
    window.dispatchEvent(
      new CustomEvent('autumn-rain:toggle', {
        detail: { enabled: next, userAction: true }
      })
    )
  }

  onMount(() => {
    let saved: string | null = null
    try {
      saved = localStorage.getItem(STORAGE_KEY)
    } catch {
      saved = null
    }
    const prefersReduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches
    rainOn = saved !== null ? saved === 'true' : !prefersReduced
    mounted = true

    const onState = (e: Event) => {
      const detail = (e as CustomEvent<{ enabled?: boolean }>).detail
      if (typeof detail?.enabled === 'boolean') {
        rainOn = detail.enabled
      }
    }

    window.addEventListener('autumn-rain:state', onState)
    window.addEventListener('autumn-rain:toggle', onState)
    return () => {
      window.removeEventListener('autumn-rain:state', onState)
      window.removeEventListener('autumn-rain:toggle', onState)
    }
  })
</script>

<button
  type="button"
  onclick={toggleRain}
  aria-pressed={rainOn}
  aria-label={rainOn ? '暂停秋雨细丝' : '开启秋雨细丝'}
  title={rainOn ? '秋雨中（点击挂晴天娃娃停雨）' : '晴日（点击开启秋雨）'}
  class={[
    'w-8 h-8 rounded border flex items-center justify-center cursor-pointer transition-colors',
    mounted && rainOn
      ? 'border-accent-line bg-accent-soft text-accent'
      : 'border-transparent text-ink-soft hover:border-line hover:bg-subtle hover:text-accent'
  ]}
>
  {#if rainOn}
    <!-- 极简和伞图标（雨中） -->
    <svg
      class="w-4 h-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.75"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3v1.5" />
      <path d="M3.5 13a8.5 8.5 0 0 1 17 0Z" />
      <path d="M12 13v6a2 2 0 0 1-4 0" />
    </svg>
  {:else}
    <!-- 极简晴天娃娃线稿（停雨） -->
    <svg
      class="w-4 h-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.75"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M12 2.5v2" />
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M10.8 8.3h.01M13.2 8.3h.01" />
      <path d="M9.5 12h5" />
      <path d="M9.5 12l-2.5 8 2.5-1.4 2.5 1.9 2.5-1.9 2.5 1.4-2.5-8" />
    </svg>
  {/if}
</button>
