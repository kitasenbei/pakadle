import { randomBytes, timingSafeEqual } from 'node:crypto'
import type { Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import type { DiscordConfig } from '../config'
import { AppError } from '../errors'

export interface DiscordOptions {
  discord: DiscordConfig | null
  publicUrl: string
  // Swappable so tests can stand in for Discord.
  fetch: typeof fetch
}

export interface DiscordUser {
  id: string
  username: string
  global_name: string | null
  avatar: string | null
}

// What brought the player to Discord: registering through an event link, or proving who they
// are before saying when they're free.
export type DiscordPurpose = 'register' | 'availability' | 'player'

export type DiscordAnswer =
  | { purpose: DiscordPurpose; code: string; user: DiscordUser }
  | { purpose: DiscordPurpose; code: string; user: null; outcome: 'cancelled' | 'failed' }

const DISCORD = 'https://discord.com'
const STATE_COOKIE = 'pm_discord'
// Every round trip comes back to the one address registered with Discord.
const CALLBACK_PATH = '/api/register/discord/callback'

function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

// Asks Discord who the player is (identify only), and keeps nothing but the answer: the access
// token is given back at once.
export function discordSignIn(options: DiscordOptions) {
  const redirectUri = `${options.publicUrl}${CALLBACK_PATH}`
  const basic = () =>
    `Basic ${Buffer.from(`${options.discord?.clientId}:${options.discord?.clientSecret}`).toString('base64')}`

  // Sends the player to Discord, remembering why and a one-time value that proves the answer
  // coming back belongs to this browser.
  const start = (c: Context, purpose: DiscordPurpose, code: string): Response => {
    if (!options.discord) {
      throw new AppError(404, 'Discord is not set up here')
    }
    const state = randomBytes(16).toString('base64url')
    setCookie(c, STATE_COOKIE, `${state}.${purpose}.${code}`, {
      httpOnly: true,
      secure: true,
      // Lax so the cookie comes back on Discord's redirect, which is a top-level navigation.
      sameSite: 'Lax',
      path: CALLBACK_PATH,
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
  }

  const finish = async (c: Context): Promise<DiscordAnswer> => {
    const [state, purpose, code] = (getCookie(c, STATE_COOKIE) ?? '').split('.')
    deleteCookie(c, STATE_COOKIE, { path: CALLBACK_PATH, secure: true })
    if (
      !state ||
      !code ||
      (purpose !== 'register' && purpose !== 'availability' && purpose !== 'player') ||
      !sameText(state, c.req.query('state') ?? '')
    ) {
      throw new AppError(400, "This didn't start in this browser. Open your link again and try once more")
    }
    if (c.req.query('error') || !c.req.query('code')) {
      return { purpose, code, user: null, outcome: 'cancelled' }
    }
    if (!options.discord) {
      return { purpose, code, user: null, outcome: 'failed' }
    }
    try {
      const token = await options.fetch(`${DISCORD}/api/oauth2/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: basic() },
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
      const user = (await me.json()) as DiscordUser
      void options
        .fetch(`${DISCORD}/api/oauth2/token/revoke`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: basic() },
          body: new URLSearchParams({ token: accessToken, token_type_hint: 'access_token' }),
        })
        .catch(() => undefined)
      return { purpose, code, user }
    } catch (error) {
      console.error('Discord sign-in failed', error)
      return { purpose, code, user: null, outcome: 'failed' }
    }
  }

  return { start, finish }
}
