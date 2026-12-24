export interface HeadingItem {
  depth: number
  slug: string
  text: string
}

export function filterTocHeadings(headings: HeadingItem[]): HeadingItem[] {
  return headings.filter((h) => h.depth >= 2 && h.depth <= 3)
}

export function observeActiveHeading(
  slugs: string[],
  onChange: (slug: string) => void
): () => void {
  if (slugs.length === 0) return () => {}

  const elements = slugs
    .map((slug) => document.getElementById(slug))
    .filter((el): el is HTMLElement => Boolean(el))

  if (elements.length === 0) return () => {}

  let ticking = false

  const updateActive = () => {
    ticking = false
    const atBottom =
      window.innerHeight + window.scrollY >=
      document.documentElement.scrollHeight - 24

    if (atBottom) {
      onChange(elements[elements.length - 1].id)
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
    onChange(current)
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
}

export function portal(node: HTMLElement) {
  document.body.appendChild(node)
  return {
    destroy() {
      if (node.parentNode === document.body) {
        document.body.removeChild(node)
      }
    }
  }
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}
