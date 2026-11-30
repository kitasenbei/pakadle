import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { logger } from 'hono/logger'
import { requestId } from 'hono/request-id'
import { secureHeaders } from 'hono/secure-headers'
import { createApp } from './app'
import type { DiscordConfig } from './config'
import type { Db } from './db'

export interface SiteOptions {
  staticDir: string | null
  build: string
  publicUrl?: string
  discord?: DiscordConfig | null
}

export function createSite(db: Db, options: SiteOptions): Hono {
  const site = new Hono()
  site.use('*', requestId(), logger(), secureHeaders())

  site.get('/healthz', (c) => c.json({ ok: true, build: options.build }))
  site.route(
    '/',
    createApp(db, { discord: options.discord ?? null, publicUrl: options.publicUrl ?? '', fetch: globalThis.fetch }),
  )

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
