import { serve } from '@hono/node-server'
import { loadConfig } from './config'
import { openDatabase } from './db'
import { createSite } from './site'
import { ensureRootUser } from './store/users'

const config = loadConfig(process.env)
const db = openDatabase(config.databasePath)
ensureRootUser(db, config.adminToken)
const site = createSite(db, config)

serve({ fetch: site.fetch, port: config.port }, (info) => {
  console.log(`Pakadle Management ${config.build} listening on http://localhost:${info.port}`)
})
