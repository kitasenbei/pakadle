import { type Context, Hono } from 'hono'
import { setCookie } from 'hono/cookie'
import type { Db } from '../db'
import { type AppEnv, SESSION_COOKIE } from '../http'
import { LIMITS } from '@pakadle/shared'
import { createPlayerSession } from '../store/auth'
import { playsInAnyEvent } from '../store/participants'
import { type DiscordAnswer, type DiscordOptions, discordSignIn } from './discord'

// Players sign in with Discord to see the events they're in. No account is made; the session ends
// with the browser, and on the server after a few hours.
export function playerRoutes(db: Db, options: DiscordOptions) {
  const router = new Hono<AppEnv>()
  const discord = discordSignIn(options)
  const page = (outcome?: string) => `${options.publicUrl}/#/${outcome ? `discord/${outcome}` : ''}`

  router.get('/discord', (c) => discord.start(c, 'player', 'events'))

  const answer = (c: Context, result: DiscordAnswer): Response => {
    if (!result.user) {
      return c.redirect(page(result.outcome))
    }
    if (!playsInAnyEvent(db, result.user.id)) {
      return c.redirect(page('none'))
    }
    const name = (result.user.global_name || result.user.username).trim().slice(0, LIMITS.name_length)
    // No expiry on the cookie, so it goes when the browser closes.
    setCookie(c, SESSION_COOKIE, createPlayerSession(db, result.user.id, name), {
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
      path: '/',
    })
    return c.redirect(page())
  }

  return { router, answer }
}
