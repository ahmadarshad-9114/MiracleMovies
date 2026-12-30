import express from 'express'
import { resolve } from 'node:path'
import { accounts } from './accounts.mjs'
import { createApi } from './api.mjs'

export async function createApp(env = {}, { dev = false, database, request } = {}) {
  const { app, secure } = createApi(env, { dev, request })
  // The site runs entirely with browser-local lists. Only explicitly configured
  // instances (e.g. legacy account tests) mount the optional account routes.
  const db = database ? accounts(app, { path: database, secure }) : null
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Unknown endpoint.' }))
  let vite
  if (dev) {
    const { createServer } = await import('vite')
    vite = await createServer({
      server: {
        middlewareMode: true,
        hmr: false,
        fs: {
          deny: [
            '.env',
            '.env.*',
            '*.{crt,pem}',
            '**/.git/**',
            '**/data/**',
            '**/.work/**',
            '**/server/**',
            '**/*.sqlite*',
          ],
        },
      },
      appType: 'spa',
    })
    app.use(vite.middlewares)
  } else {
    app.use(
      express.static('dist', {
        index: false,
        maxAge: '1h',
        setHeaders: (res, p) => {
          if (p.endsWith('index.html')) res.set('Cache-Control', 'no-cache')
        },
      }),
    )
    app.get('/{*path}', (req, res) => {
      if (!req.accepts('html') || req.path.includes('.')) return res.sendStatus(404)
      res.set('Cache-Control', 'no-cache').sendFile(resolve('dist/index.html'))
    })
  }
  app.use((err, _req, res, _next) => {
    const bad = err.status >= 400 && err.status < 500
    res
      .status(bad ? err.status : 500)
      .json({ error: bad ? 'Invalid request.' : 'Unable to complete request.' })
  })
  return {
    app,
    close: async () => {
      await vite?.close()
      db?.close()
    },
  }
}
