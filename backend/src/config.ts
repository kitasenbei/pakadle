export interface Config {
  port: number
  databasePath: string
  adminToken: string
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const adminToken = env.ADMIN_TOKEN
  if (!adminToken) {
    throw new Error('ADMIN_TOKEN is required')
  }
  const port = Number(env.PORT ?? 8000)
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error('PORT must be a positive integer')
  }
  return {
    port,
    databasePath: env.DATABASE_PATH ?? 'pakadle-management.db',
    adminToken,
  }
}
