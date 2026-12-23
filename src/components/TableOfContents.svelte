<script lang="ts">
  import { onMount } from 'svelte'

  interface HeadingItem {
    depth: number
    slug: string
    text: string
  }

  let { headings = [] }: { headings: HeadingItem[] } = $props()

  let items = $derived(headings.filter((h) => h.depth >= 2 && h.depth <= 3))
  let minDepth = $derived(
    items.length > 0 ? Math.min(...items.map((h) => h.depth)) : 2
  )
  let activeSlug = $state<string>('')

  onMount(() => {
    if (items.length === 0) return
    activeSlug = items[0].slug

    const elements = items
      .map((item) => document.getElementById(item.slug))
      .filter((el): el is HTMLElement => Boolean(el))

    if (elements.length === 0) return

    let ticking = false

    const updateActive = () => {
      ticking = false
      const atBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 24

      if (atBottom) {
        activeSlug = elements[elements.length - 1].id
        return
      }

      const threshold = 136
      let current = elements[0].id
      for (const el of elements) {
        if (el.getBoundingClientRect().top <= threshold) {
          current = el.id
        } else {
          break
        }
      }
      activeSlug = current
    }

    const onScroll = () => {
      if (!ticking) {
        ticking = true
        requestAnimationFrame(updateActive)
      }
    }

    updateActive()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })

    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  })
</script>

{#if items.length > 0}
  <nav
    aria-label="文章目录"
    class="bg-surface border border-line rounded-sm p-4"
  >
    <div
      class="flex items-center gap-2 pb-3 mb-3 border-b border-line text-xs tracking-[0.18em] text-ink-muted font-bold"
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
    </div>

    <ul class="space-y-1 border-l border-line text-xs leading-relaxed">
      {#each items as item (item.slug)}
        {@const isActive = activeSlug === item.slug}
        {@const indent = item.depth > minDepth ? 'pl-5' : 'pl-3'}
        <li>
          <a
            href={`#${item.slug}`}
            onclick={() => (activeSlug = item.slug)}
            class={[
              'block py-1 -ml-px border-l-2 transition-colors truncate',
              indent,
              isActive
                ? 'border-accent text-accent font-bold'
                : 'border-transparent text-ink-muted hover:text-ink hover:border-line-strong'
            ]}
            title={item.text}
          >
            {item.text}
          </a>
        </li>
      {/each}
    </ul>
  </nav>
{/if}
