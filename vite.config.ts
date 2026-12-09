import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// GitHub Pages serves the app from /SPS/
const base = process.env.GITHUB_PAGES ? '/SPS/' : '/'

export default defineConfig({
  base,
  define: {
    __BUILD__: JSON.stringify(new Date().toLocaleString('ru-RU', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' }))
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'SPS-тренажёр',
        short_name: 'SPS',
        description: 'Тренажёр программирования SPS Siemens S7 в стиле TIA Portal: KOP, FUP, SCL',
        lang: 'ru',
        theme_color: '#101418',
        background_color: '#101418',
        display: 'standalone',
        orientation: 'any',
        start_url: '.',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,woff2}']
      }
    })
  ],
  test: {
    include: ['src/**/*.test.ts']
  }
})
