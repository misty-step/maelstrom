import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [
    {
      name: 'standalone-legal-dev',
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.url === '/privacy' || req.url === '/privacy/') req.url = '/privacy.html'
          else if (req.url === '/terms' || req.url === '/terms/') req.url = '/terms.html'
          next()
        })
      },
    },
  ],
  server: {
    proxy: {
      '/art/bell': 'http://127.0.0.1:8787',
      '/art/mini/bell': 'http://127.0.0.1:8787',
      '/api': 'http://127.0.0.1:8787',
    },
  },
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        main: 'index.html',
        privacy: 'privacy.html',
        terms: 'terms.html',
      },
    },
  },
})
