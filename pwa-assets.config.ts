import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

// logo.svg is a full-bleed square, so no padding: the OS rounds or masks the corners itself.
const fill = { padding: 0, resizeOptions: { background: '#022c22' } }

export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    transparent: { ...minimal2023Preset.transparent, ...fill },
    maskable: { ...minimal2023Preset.maskable, ...fill },
    apple: { ...minimal2023Preset.apple, ...fill },
  },
  images: ['public/logo.svg'],
})
