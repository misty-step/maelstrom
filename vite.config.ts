import { defineConfig } from 'vite'
export default defineConfig({
  server: {
    proxy: {
      '/art/bell': 'http://127.0.0.1:8787',
      '/art/mini/bell': 'http://127.0.0.1:8787',
      '/api': 'http://127.0.0.1:8787',
    },
  },
  build: { target: 'es2022', assetsInlineLimit: 0 },
})
