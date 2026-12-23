import { defineConfig, fontProviders } from 'astro/config'
import { unified } from '@astrojs/markdown-remark'
import svelte from '@astrojs/svelte'
import tailwindcss from '@tailwindcss/vite'
import remarkToc from 'remark-toc'
import pagefind from 'astro-pagefind'

// https://astro.build/config
export default defineConfig({
  prefetch: true,
  redirects: {
    '/': '/blog'
  },
  integrations: [pagefind(), svelte()],
  vite: {
    plugins: [tailwindcss()]
  },
  markdown: {
    processor: unified({
      remarkPlugins: [[remarkToc, { heading: '目录', maxDepth: 3 }]]
    })
  },
  fonts: [
    {
      provider: fontProviders.google(),
      name: 'LXGW WenKai TC',
      cssVariable: '--font-lxgw-wenkai',
      styles: ['normal'],
      weights: ['400', '700']
    },
    {
      provider: fontProviders.fontsource(),
      name: 'Cascadia Code',
      cssVariable: '--font-cascadia-code',
      styles: ['normal'],
      weights: ['400', '700'],
      unicodeRange: [
        'U+0000-00FF',
        'U+0131',
        'U+0152-0153',
        'U+02BB-02BC',
        'U+02C6',
        'U+02DA',
        'U+02DC',
        'U+0304',
        'U+0308',
        'U+0329',
        'U+2000-206F',
        'U+20AC',
        'U+2122',
        'U+2191',
        'U+2193',
        'U+2212',
        'U+2215',
        'U+FEFF',
        'U+FFFD'
      ]
    }
  ]
})
