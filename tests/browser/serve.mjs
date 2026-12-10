import { preview } from 'vite'

// Match nginx.conf's public reading routes, rather than Vite's index.html fallback.
await preview({
  plugins: [{
    name: 'reading-production-routes',
    configurePreviewServer(server) {
      server.middlewares.use((request, _response, next) => {
        const url = new URL(request.url, 'http://127.0.0.1')
        if (/^\/global\/(zh-cn|zh-tw)\/sutras(?:\/[^/]+)?\/?$/.test(url.pathname)) {
          request.url = '/documents' + url.pathname.replace(/\/$/, '') + '.html' + url.search
        }
        next()
      })
    },
  }],
  preview: { host: '127.0.0.1', port: 4189, strictPort: true },
})
