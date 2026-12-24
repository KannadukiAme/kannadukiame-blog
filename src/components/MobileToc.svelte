<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte'
  import { fade, fly } from 'svelte/transition'
  import {
    filterTocHeadings,
    observeActiveHeading,
    portal,
    prefersReducedMotion,
    type HeadingItem
  } from '@utils/toc-spy'

  let { headings = [] }: { headings: HeadingItem[] } = $props()

  let open = $state(false)
  let activeSlug = $state('')
  let listEl = $state<HTMLUListElement | undefined>(undefined)

  let items = $derived(filterTocHeadings(headings))
  let minDepth = $derived(
    items.length > 0 ? Math.min(...items.map((h) => h.depth)) : 2
  )

  function syncBodyLock(locked: boolean) {
    if (typeof document === 'undefined') return
    document.body.classList.toggle('overflow-hidden', locked)
  }

  async function openDrawer() {
    open = true
    syncBodyLock(true)
    await tick()
    const activeEl = listEl?.querySelector<HTMLElement>('[data-active="true"]')
    activeEl?.scrollIntoView({ block: 'nearest' })
  }

  function closeDrawer() {
    if (!open) return
    open = false
    syncBodyLock(false)
  }

  function toggleDrawer() {
    if (open) {
      closeDrawer()
    } else {
      openDrawer()
    }
  }

  function jumpToHeading(e: MouseEvent, slug: string) {
    e.preventDefault()
    activeSlug = slug
    closeDrawer()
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
    if (items.length === 0) return
    activeSlug = items[0].slug

    const stopSpy = observeActiveHeading(
      items.map((item) => item.slug),
      (slug) => {
        activeSlug = slug
      }
    )

    const onKeydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) {
        closeDrawer()
      }
    }

    const onBeforePrep = () => {
      closeDrawer()
    }

    const mq = window.matchMedia('(min-width: 1280px)')
    const onMqChange = (e: MediaQueryListEvent) => {
      if (e.matches && open) {
        closeDrawer()
      }
    }

    document.addEventListener('keydown', onKeydown)
    document.addEventListener('astro:before-preparation', onBeforePrep)
    mq.addEventListener('change', onMqChange)

    return () => {
      stopSpy()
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

{#if items.length > 0}
  <button
    type="button"
    onclick={toggleDrawer}
    aria-expanded={open}
    aria-controls="mobile-toc-drawer"
    aria-label={open ? '关闭文章目录' : '打开文章目录'}
    title="文章目次"
    class={[
      'xl:hidden w-10 h-10 rounded-sm border cursor-pointer inline-flex items-center justify-center transition-colors',
      open
        ? 'border-accent-line bg-accent-soft text-accent'
        : 'border-line bg-surface text-ink-soft hover:border-accent hover:text-accent'
    ]}
  >
    <svg
      class="w-4 h-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M8 6h12" />
      <path d="M8 12h12" />
      <path d="M8 18h9" />
      <circle cx="4" cy="6" r="1" fill="currentColor" stroke="none" />
      <circle cx="4" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="4" cy="18" r="1" fill="currentColor" stroke="none" />
    </svg>
  </button>

  {#if open}
    <div use:portal class="fixed inset-0 z-[60] xl:hidden" data-pagefind-ignore>
      <div
        transition:fade={{ duration: motionDuration }}
        onclick={closeDrawer}
        aria-hidden="true"
        class="absolute inset-0 bg-black/45"
      ></div>

      <nav
        id="mobile-toc-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="文章目录"
        transition:fly={{ y: 24, duration: motionDuration }}
        class="absolute inset-x-0 bottom-0 max-h-[72vh] rounded-t-sm border-t border-line bg-surface flex flex-col sm:inset-y-0 sm:left-auto sm:right-0 sm:w-80 sm:max-w-[85vw] sm:max-h-none sm:rounded-none sm:border-t-0 sm:border-l"
      >
        <div
          class="px-5 py-3.5 border-b border-line flex items-center justify-between shrink-0"
        >
          <div class="flex items-center gap-2">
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
            <span class="text-xs tracking-[0.18em] text-ink-muted font-bold">
              目次
            </span>
            <span class="text-[11px] font-mono text-ink-muted">
              · {items.length} 节
            </span>
          </div>

          <button
            type="button"
            onclick={closeDrawer}
            aria-label="关闭文章目录"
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

        <div class="flex-1 overflow-y-auto px-5 py-4">
          <ul
            bind:this={listEl}
            class="space-y-1 border-l border-line text-sm leading-relaxed"
          >
            {#each items as item (item.slug)}
              {@const isActive = activeSlug === item.slug}
              {@const indent = item.depth > minDepth ? 'pl-6' : 'pl-3.5'}
              <li>
                <a
                  href={`#${item.slug}`}
                  data-active={isActive ? 'true' : undefined}
                  onclick={(e) => jumpToHeading(e, item.slug)}
                  class={[
                    'block py-2 -ml-px border-l-2 transition-colors break-words',
                    indent,
                    isActive
                      ? 'border-accent text-accent font-bold bg-accent-soft/60 rounded-r-sm'
                      : 'border-transparent text-ink-soft hover:text-ink hover:border-line-strong'
                  ]}
                >
                  {item.text}
                </a>
              </li>
            {/each}
          </ul>
        </div>
      </nav>
    </div>
  {/if}
{/if}
