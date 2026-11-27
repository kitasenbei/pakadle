export interface Config {
  port: number
  databasePath: string
  adminToken: string
  staticDir: string | null
  build: string
  // Where the site is reached from browsers; Discord sends players back here.
  publicUrl: string
  discord: DiscordConfig | null
}

export interface DiscordConfig {
  clientId: string
  clientSecret: string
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
    staticDir: env.STATIC_DIR ?? null,
    build: env.BUILD ?? 'dev',
    publicUrl: (env.PUBLIC_URL ?? 'http://localhost:5173').replace(/\/$/, ''),
    discord:
      env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET
        ? { clientId: env.DISCORD_CLIENT_ID, clientSecret: env.DISCORD_CLIENT_SECRET }
        : null,
  }
}
