import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './', // works in any GitHub Pages folder
  plugins: [react(), VitePWA({
    registerType: 'autoUpdate',
    includeAssets: ['icon-180.png'],
    manifest: {
      name: 'Haushaltsplaner', short_name: 'Haushalt', lang: 'de', display: 'standalone', orientation: 'portrait',
      start_url: './', scope: './', background_color: '#f3f5f1', theme_color: '#f3f5f1',
      icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }],
    },
  })],
})
