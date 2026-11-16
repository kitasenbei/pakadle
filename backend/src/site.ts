import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { createApp } from './app'
import type { Db } from './db'

export interface SiteOptions {
  staticDir: string | null
  build: string
}

export function createSite(db: Db, options: SiteOptions): Hono {
  const site = new Hono()

  site.get('/healthz', (c) => c.json({ ok: true, build: options.build }))
  site.route('/', createApp(db))

  if (options.staticDir !== null) {
    site.use(
      '*',
      serveStatic({
        root: options.staticDir,
        onFound: (path, c) => {
          c.header('Cache-Control', path.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache')
        },
      }),
    )
  }

  site.notFound((c) => c.json({ detail: 'Not found' }, 404))

  return site
}
