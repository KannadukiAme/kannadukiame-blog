<script lang="ts">
  import { onDestroy, onMount } from 'svelte'
  import { fade, fly } from 'svelte/transition'
  import siteConfig from '@utils/config'
  import {
    filterTocHeadings,
    observeActiveHeading,
    portal,
    prefersReducedMotion,
    type HeadingItem
  } from '@utils/toc-spy'

  interface Props {
    pathname: string
    headings?: HeadingItem[]
  }

  let { pathname, headings = [] }: Props = $props()

  const RAIN_STORAGE_KEY = 'autumnRain'

  let open = $state(false)
  let isDarkMode = $state(false)
  let rainOn = $state(true)
  let activeSlug = $state('')

  let items = $derived(filterTocHeadings(headings))
  let minDepth = $derived(
    items.length > 0 ? Math.min(...items.map((h) => h.depth)) : 2
  )

  function normalizePath(path: string) {
    return path === '/' ? '/' : path.replace(/\/+$/, '')
  }

  function isActiveLink(href: string) {
    const link = normalizePath(href)
    const current = normalizePath(pathname)
    return link === '/'
      ? current === '/'
      : current === link || current.startsWith(link + '/')
  }

  function syncBodyLock(locked: boolean) {
    if (typeof document === 'undefined') return
    document.body.classList.toggle('overflow-hidden', locked)
  }

  function openMenu() {
    open = true
    syncBodyLock(true)
  }

  function closeMenu(keepBodyLocked = false) {
    if (!open) return
    open = false
    if (!keepBodyLocked) {
      syncBodyLock(false)
    }
  }

  function toggleMenu() {
    if (open) {
      closeMenu()
    } else {
      openMenu()
    }
  }

  function openSearch() {
    closeMenu(true)
    requestAnimationFrame(() => {
      window.dispatchEvent(new CustomEvent('search:open'))
    })
  }

  function toggleRain() {
    const next = !rainOn
    rainOn = next
    try {
      localStorage.setItem(RAIN_STORAGE_KEY, String(next))
    } catch {
      // Ignore storage errors
    }
    window.dispatchEvent(
      new CustomEvent('autumn-rain:toggle', {
        detail: { enabled: next, userAction: true }
      })
    )
  }

  function toggleDarkMode() {
    const next = !isDarkMode
    isDarkMode = next
    try {
      localStorage.setItem('darkMode', String(next))
    } catch {
      // Ignore storage errors
    }
    document.documentElement.dataset.mode = next ? 'dark' : 'light'
    window.dispatchEvent(
      new CustomEvent('theme:toggle', {
        detail: { dark: next, userAction: true }
      })
    )
  }

  function jumpToHeading(e: MouseEvent, slug: string) {
    e.preventDefault()
    activeSlug = slug
    closeMenu()
    requestAnimationFrame(() => {
      const target = document.getElementById(slug)
      if (target) {
        target.scrollIntoView({
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
          block: 'start'
        })
        history.replaceState(null, '', `#${slug}`)
      }
    })
  }

  onMount(() => {
    try {
      isDarkMode = localStorage.getItem('darkMode') === 'true'
    } catch {
      isDarkMode = false
    }

    let savedRain: string | null = null
    try {
      savedRain = localStorage.getItem(RAIN_STORAGE_KEY)
    } catch {
      savedRain = null
    }
    rainOn = savedRain !== null ? savedRain === 'true' : !prefersReducedMotion()

    const onThemeToggle = (e: Event) => {
      const detail = (e as CustomEvent<{ dark?: boolean }>).detail
      if (typeof detail?.dark === 'boolean') {
        isDarkMode = detail.dark
      }
    }

    const onRainState = (e: Event) => {
      const detail = (e as CustomEvent<{ enabled?: boolean }>).detail
      if (typeof detail?.enabled === 'boolean') {
        rainOn = detail.enabled
      }
    }

    const onKeydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) {
        closeMenu()
      }
    }

    const onBeforePrep = () => {
      closeMenu()
    }

    const mq = window.matchMedia('(min-width: 768px)')
    const onMqChange = (e: MediaQueryListEvent) => {
      if (e.matches && open) {
        closeMenu()
      }
    }

    let stopSpy = () => {}
    if (items.length > 0) {
      activeSlug = items[0].slug
      stopSpy = observeActiveHeading(
        items.map((item) => item.slug),
        (slug) => {
          activeSlug = slug
        }
      )
    }

    window.addEventListener('theme:toggle', onThemeToggle)
    window.addEventListener('autumn-rain:state', onRainState)
    window.addEventListener('autumn-rain:toggle', onRainState)
    document.addEventListener('keydown', onKeydown)
    document.addEventListener('astro:before-preparation', onBeforePrep)
    mq.addEventListener('change', onMqChange)

    return () => {
      stopSpy()
      window.removeEventListener('theme:toggle', onThemeToggle)
      window.removeEventListener('autumn-rain:state', onRainState)
      window.removeEventListener('autumn-rain:toggle', onRainState)
      document.removeEventListener('keydown', onKeydown)
      document.removeEventListener('astro:before-preparation', onBeforePrep)
      mq.removeEventListener('change', onMqChange)
    }
  })

  onDestroy(() => {
    if (open) {
      syncBodyLock(false)
    }
  })

  let motionDuration = $derived(prefersReducedMotion() ? 0 : 200)
</script>

<button
  type="button"
  onclick={toggleMenu}
  aria-expanded={open}
  aria-controls="mobile-menu-drawer"
  aria-label={open ? '关闭菜单' : '打开菜单'}
  title={open ? '关闭菜单' : '菜单'}
  class={[
    'md:hidden w-9 h-9 rounded-sm border flex items-center justify-center cursor-pointer transition-colors',
    open
      ? 'border-accent-line bg-accent-soft text-accent'
      : 'border-line bg-surface text-ink-soft hover:border-accent hover:text-accent'
  ]}
>
  {#if open}
    <svg
      class="w-4 h-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  {:else}
    <svg
      class="w-4 h-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h16" />
    </svg>
  {/if}
</button>

{#if open}
  <div use:portal class="fixed inset-0 z-[60] md:hidden" data-pagefind-ignore>
    <div
      transition:fade={{ duration: motionDuration }}
      onclick={() => closeMenu()}
      aria-hidden="true"
      class="absolute inset-0 bg-black/45"
    ></div>

    <aside
      id="mobile-menu-drawer"
      role="dialog"
      aria-modal="true"
      aria-label="站点菜单"
      transition:fly={{ x: 288, duration: motionDuration }}
      class="absolute top-0 right-0 bottom-0 w-72 max-w-[85vw] bg-surface border-l border-line flex flex-col"
    >
      <div
        class="h-16 px-5 border-b border-line flex items-center justify-between shrink-0"
      >
        <div
          class="flex items-center gap-2 text-xs tracking-[0.18em] text-ink-muted font-bold"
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
          <span>{siteConfig.heading} · 菜单</span>
        </div>

        <button
          type="button"
          onclick={() => closeMenu()}
          aria-label="关闭菜单"
          class="w-8 h-8 rounded-sm border border-line text-ink-muted hover:text-accent hover:border-accent flex items-center justify-center cursor-pointer transition-colors"
        >
          <svg
            class="w-4 h-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
      </div>

      <div class="flex-1 overflow-y-auto px-5 py-5 space-y-5">
        <!-- 主导航 -->
        <section aria-label="主导航">
          <p class="text-[11px] tracking-[0.18em] text-ink-muted mb-2.5">
            导航
          </p>
          <div class="grid grid-cols-2 gap-2">
            {#each siteConfig.nav as item (item.href)}
              {@const active = isActiveLink(item.href)}
              <a
                href={item.href}
                onclick={() => closeMenu()}
                class={[
                  'px-3 py-2.5 rounded-sm border text-center text-sm tracking-[0.14em] font-bold transition-colors',
                  active
                    ? 'border-accent-line bg-accent-soft text-accent'
                    : 'border-line bg-page text-ink-soft hover:border-accent hover:text-accent'
                ]}
              >
                {item.name}
              </a>
            {/each}
          </div>
        </section>

        <!-- 功能按钮 -->
        <section aria-label="快捷功能">
          <p class="text-[11px] tracking-[0.18em] text-ink-muted mb-2.5">
            功能
          </p>
          <div class="space-y-2">
            <button
              type="button"
              onclick={openSearch}
              class="w-full px-3.5 py-2.5 rounded-sm border border-line bg-page text-ink-soft hover:border-accent hover:text-accent flex items-center justify-between text-sm cursor-pointer transition-colors"
            >
              <span class="inline-flex items-center gap-2">
                <span class="w-4 h-4 icon-[material-symbols--search]"></span>
                <span>搜索文章</span>
              </span>
              <kbd
                class="text-[11px] font-mono px-1.5 py-0.5 rounded-sm bg-subtle text-ink-muted border border-line"
              >
                ⌘K
              </kbd>
            </button>

            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                onclick={toggleRain}
                aria-pressed={rainOn}
                class={[
                  'px-3 py-2.5 rounded-sm border flex items-center justify-center gap-1.5 text-xs cursor-pointer transition-colors',
                  rainOn
                    ? 'border-accent-line bg-accent-soft text-accent font-bold'
                    : 'border-line bg-page text-ink-soft hover:border-accent hover:text-accent'
                ]}
              >
                {#if rainOn}
                  <svg
                    class="w-4 h-4 shrink-0"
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
                  <span>秋雨中</span>
                {:else}
                  <svg
                    class="w-4 h-4 shrink-0"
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
                    <path
                      d="M9.5 12l-2.5 8 2.5-1.4 2.5 1.9 2.5-1.9 2.5 1.4-2.5-8"
                    />
                  </svg>
                  <span>晴日</span>
                {/if}
              </button>

              <button
                type="button"
                onclick={toggleDarkMode}
                aria-pressed={isDarkMode}
                class={[
                  'px-3 py-2.5 rounded-sm border flex items-center justify-center gap-1.5 text-xs cursor-pointer transition-colors',
                  isDarkMode
                    ? 'border-accent-line bg-accent-soft text-accent font-bold'
                    : 'border-line bg-page text-ink-soft hover:border-accent hover:text-accent'
                ]}
              >
                <span
                  class="w-4 h-4 shrink-0"
                  class:icon-[ph--moon-bold]={isDarkMode}
                  class:icon-[ph--sun-bold]={!isDarkMode}
                ></span>
                <span>{isDarkMode ? '夜雨' : '浅色'}</span>
              </button>
            </div>
          </div>
        </section>

        <!-- 文章目次（仅博客文章页显示） -->
        {#if items.length > 0}
          <div class="rain-divider" aria-hidden="true"></div>

          <section aria-label="文章目录">
            <div class="flex items-center justify-between mb-3">
              <span
                class="inline-flex items-center gap-1.5 text-xs tracking-[0.18em] text-ink-muted font-bold"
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
                <span>目次</span>
              </span>
              <span class="text-[11px] font-mono text-ink-muted">
                {items.length} 节
              </span>
            </div>

            <ul class="space-y-1 border-l border-line text-xs leading-relaxed">
              {#each items as item (item.slug)}
                {@const isActive = activeSlug === item.slug}
                {@const indent = item.depth > minDepth ? 'pl-5' : 'pl-3'}
                <li>
                  <a
                    href={`#${item.slug}`}
                    onclick={(e) => jumpToHeading(e, item.slug)}
                    class={[
                      'block py-1.5 -ml-px border-l-2 transition-colors break-words',
                      indent,
                      isActive
                        ? 'border-accent text-accent font-bold'
                        : 'border-transparent text-ink-muted hover:text-ink hover:border-line-strong'
                    ]}
                  >
                    {item.text}
                  </a>
                </li>
              {/each}
            </ul>
          </section>
        {/if}
      </div>

      <div
        class="px-5 py-3.5 border-t border-line text-[11px] tracking-[0.14em] text-ink-muted text-center shrink-0"
      >
        神無月の細雨、静かに物語を読む
      </div>
    </aside>
  </div>
{/if}
