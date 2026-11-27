import { type Context, Hono } from 'hono'
import { getCookie, setCookie } from 'hono/cookie'
import { z } from 'zod'
import type { Db } from '../db'
import { AppError } from '../errors'
import { type AppEnv, parseBody } from '../http'
import {
  MAX_SLOTS,
  findAvailabilityTarget,
  getAvailability,
  hasAvailabilitySession,
  saveAvailability,
  startAvailabilitySession,
} from '../store/availability'
import { getParticipant } from '../store/participants'
import { type DiscordAnswer, type DiscordOptions, discordSignIn } from './discord'

const SESSION_COOKIE = 'pm_availability'
const COOKIE_PATH = '/api/availability'

const saveSchema = z.object({
  slots: z.array(z.number().int().min(0)).max(MAX_SLOTS),
  time_zone: z.string().max(64).nullable().optional(),
})

// A player's personal page for saying when they're free. The link alone is not enough: they
// prove with Discord that they are the account that registered, then get a short session.
export function availabilityRoutes(db: Db, options: DiscordOptions) {
  const router = new Hono<AppEnv>()
  const discord = discordSignIn(options)
  const page = (code: string, outcome?: string) =>
    `${options.publicUrl}/#/availability/${code}${outcome ? `/${outcome}` : ''}`

  const signedIn = (c: Context, participantId: number): boolean => {
    const [id, token] = (getCookie(c, SESSION_COOKIE) ?? '').split('.')
    return Number(id) === participantId && Boolean(token) && hasAvailabilitySession(db, participantId, token ?? '')
  }

  const target = (c: Context) => {
    const found = findAvailabilityTarget(db, c.req.param('code') ?? '')
    if (!found) {
      throw new AppError(404, "This link isn't valid")
    }
    return found
  }

  // Discord's answer, handed over by the shared callback.
  const answer = (c: Context, result: DiscordAnswer): Response => {
    if (!result.user) {
      return c.redirect(page(result.code, result.outcome))
    }
    const found = findAvailabilityTarget(db, result.code)
    if (!found) {
      return c.redirect(page(result.code, 'invalid'))
    }
    if (result.user.id !== found.discord_id) {
      return c.redirect(page(result.code, 'mismatch'))
    }
    const token = startAvailabilitySession(db, found.participant_id)
    setCookie(c, SESSION_COOKIE, `${found.participant_id}.${token}`, {
      httpOnly: true,
      secure: true,
      sameSite: 'Lax',
      path: COOKIE_PATH,
      maxAge: 2 * 60 * 60,
    })
    return c.redirect(page(result.code))
  }

  router.get('/:code', (c) => {
    const found = target(c)
    const mine = signedIn(c, found.participant_id)
    return c.json({
      event_name: found.event_name,
      participant_name: found.participant_name,
      // Null when the event hides Discord avatars.
      avatar_url: getParticipant(db, found.participant_id)?.avatar_url ?? null,
      signed_in: mine,
      availability: mine ? getAvailability(db, found.participant_id) : null,
    })
  })

  router.get('/:code/discord', (c) => {
    target(c)
    return discord.start(c, 'availability', c.req.param('code') ?? '')
  })

  router.put('/:code', async (c) => {
    const found = target(c)
    if (!signedIn(c, found.participant_id)) {
      throw new AppError(401, 'Confirm with Discord first')
    }
    const data = await parseBody(c, saveSchema)
    saveAvailability(db, found.participant_id, data.slots, data.time_zone ?? null)
    return c.json(getAvailability(db, found.participant_id))
  })

  return { router, answer }
}
