import { randomBytes, timingSafeEqual } from 'node:crypto'
import { Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import type { DiscordConfig } from '../config'
import type { Db } from '../db'
import { AppError } from '../errors'
import type { AppEnv } from '../http'
import { LIMITS } from '../limits'
import { getEvent, getEventBackground } from '../store/events'
import { addDiscordParticipant, findRegistrationByCode } from '../store/registration'

export interface RegistrationOptions {
  discord: DiscordConfig | null
  publicUrl: string
  // Swappable so tests can stand in for Discord.
  fetch: typeof fetch
}

const DISCORD = 'https://discord.com'
const STATE_COOKIE = 'pm_register'
const COOKIE_PATH = '/api/register'

type Result = 'added' | 'already' | 'closed' | 'full' | 'cancelled' | 'failed'

function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

// Public: the page a registration link opens, and the round trip through Discord. Players get
// no account and no session; they become a participant waiting for the organizer's approval.
export function registrationRoutes(db: Db, options: RegistrationOptions): Hono<AppEnv> {
  const router = new Hono<AppEnv>()
  const redirectUri = `${options.publicUrl}/api/register/discord/callback`
  const page = (code: string, result: Result) => `${options.publicUrl}/#/register/${code}/${result}`

  const refusal = (code: string): Result | null => {
    const registration = findRegistrationByCode(db, code)
    if (!registration || !registration.open) return 'closed'
    if (registration.limit !== null && registration.participants >= registration.limit) return 'full'
    return null
  }

  router.get('/discord/callback', async (c) => {
    const [state, code] = (getCookie(c, STATE_COOKIE) ?? '').split('.')
    deleteCookie(c, STATE_COOKIE, { path: COOKIE_PATH, secure: true })
    const returned = c.req.query('state') ?? ''
    if (!state || !code || !sameText(state, returned)) {
      throw new AppError(400, "This sign-up didn't start in this browser. Open the registration link and try again")
    }
    if (c.req.query('error') || !c.req.query('code')) {
      return c.redirect(page(code, 'cancelled'))
    }
    if (!options.discord) {
      return c.redirect(page(code, 'failed'))
    }

    let discordUser: { id: string; username: string; global_name: string | null; avatar: string | null }
    try {
      const token = await options.fetch(`${DISCORD}/api/oauth2/token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${Buffer.from(`${options.discord.clientId}:${options.discord.clientSecret}`).toString('base64')}`,
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: c.req.query('code') ?? '',
          redirect_uri: redirectUri,
        }),
      })
      if (!token.ok) throw new Error(`token ${token.status}`)
      const { access_token: accessToken } = (await token.json()) as { access_token: string }
      const me = await options.fetch(`${DISCORD}/api/users/@me`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      if (!me.ok) throw new Error(`user ${me.status}`)
      discordUser = (await me.json()) as typeof discordUser
      // Nothing is kept from Discord but the ID and name, so the access token is given back at once.
      void options
        .fetch(`${DISCORD}/api/oauth2/token/revoke`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Authorization: `Basic ${Buffer.from(`${options.discord.clientId}:${options.discord.clientSecret}`).toString('base64')}`,
          },
          body: new URLSearchParams({ token: accessToken, token_type_hint: 'access_token' }),
        })
        .catch(() => undefined)
    } catch (error) {
      console.error('Discord registration failed', error)
      return c.redirect(page(code, 'failed'))
    }

    const refused = refusal(code)
    const registration = findRegistrationByCode(db, code)
    if (refused || !registration) {
      return c.redirect(page(code, refused ?? 'closed'))
    }
    const name = (discordUser.global_name || discordUser.username).trim().slice(0, LIMITS.name_length)
    const added = addDiscordParticipant(db, registration.event_id, {
      id: discordUser.id,
      name,
      avatar: discordUser.avatar,
    })
    return c.redirect(page(code, added))
  })

  router.get('/:code', (c) => {
    const registration = findRegistrationByCode(db, c.req.param('code'))
    if (!registration) {
      throw new AppError(404, "This registration link isn't valid")
    }
    return c.json({
      event_name: registration.event_name,
      open: registration.open,
      full: registration.limit !== null && registration.participants >= registration.limit,
      discord: options.discord !== null,
      has_background: getEvent(db, registration.event_id)?.has_background ?? false,
      avatars: getEvent(db, registration.event_id)?.discord_avatars ?? false,
    })
  })

  // The event's image, shown on its registration page to anyone the link was shared with.
  router.get('/:code/background', (c) => {
    const registration = findRegistrationByCode(db, c.req.param('code'))
    const background = registration ? getEventBackground(db, registration.event_id) : null
    if (!background) {
      throw new AppError(404, 'No image')
    }
    return c.body(new Uint8Array(background.data), 200, {
      'Content-Type': background.type,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    })
  })

  // Sends the player to Discord, remembering which event and a one-time value that proves the
  // answer coming back belongs to this browser.
  router.get('/:code/discord', (c) => {
    const code = c.req.param('code')
    const refused = refusal(code)
    if (refused || !options.discord) {
      return c.redirect(page(code, refused ?? 'failed'))
    }
    const state = randomBytes(16).toString('base64url')
    setCookie(c, STATE_COOKIE, `${state}.${code}`, {
      httpOnly: true,
      secure: true,
      // Lax so the cookie comes back on Discord's redirect, which is a top-level navigation.
      sameSite: 'Lax',
      path: COOKIE_PATH,
      maxAge: 10 * 60,
    })
    const authorize = new URL(`${DISCORD}/oauth2/authorize`)
    authorize.search = new URLSearchParams({
      client_id: options.discord.clientId,
      response_type: 'code',
      scope: 'identify',
      redirect_uri: redirectUri,
      state,
      prompt: 'none',
    }).toString()
    return c.redirect(authorize.toString())
  })

  return router
}
