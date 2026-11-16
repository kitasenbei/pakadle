import { serve } from '@hono/node-server'
import { createApp } from './app'
import { loadConfig } from './config'
import { openDatabase } from './db'
import { ensureRootUser } from './store/users'

const config = loadConfig(process.env)
const db = openDatabase(config.databasePath)
ensureRootUser(db, config.adminToken)
const app = createApp(db)

serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`Pakadle Management API listening on http://localhost:${info.port}`)
})
