<script lang="ts">
  import { onMount } from 'svelte'

  let isDarkMode = $state(false)

  function toggleDarkMode() {
    isDarkMode = !isDarkMode
    try {
      localStorage.setItem('darkMode', String(isDarkMode))
    } catch {
      // Ignore storage errors
    }
    document.documentElement.dataset.mode = isDarkMode ? 'dark' : 'light'
    window.dispatchEvent(
      new CustomEvent('theme:toggle', {
        detail: { dark: isDarkMode, userAction: true }
      })
    )
  }

  onMount(() => {
    let saved = false
    try {
      saved = localStorage.getItem('darkMode') === 'true'
    } catch {
      saved = false
    }
    isDarkMode = saved
    document.documentElement.dataset.mode = saved ? 'dark' : 'light'

    const onThemeToggle = (e: Event) => {
      const detail = (e as CustomEvent<{ dark?: boolean }>).detail
      if (typeof detail?.dark === 'boolean') {
        isDarkMode = detail.dark
      }
    }

    window.addEventListener('theme:toggle', onThemeToggle)
    return () => {
      window.removeEventListener('theme:toggle', onThemeToggle)
    }
  })
</script>

<button
  type="button"
  onclick={toggleDarkMode}
  aria-label={isDarkMode ? '切换为秋雨浅色模式' : '切换为夜雨深色模式'}
  title={isDarkMode ? '夜雨模式（点击切换浅色）' : '和纸浅色（点击切换夜雨）'}
  class="w-8 h-8 rounded border border-transparent hover:border-line hover:bg-subtle text-ink-soft hover:text-accent cursor-pointer flex items-center justify-center transition-colors"
>
  <span
    class="w-4 h-4"
    class:icon-[ph--moon-bold]={isDarkMode}
    class:icon-[ph--sun-bold]={!isDarkMode}
  ></span>
</button>
