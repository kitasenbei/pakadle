import { type Context, Hono } from 'hono'
import type { Db } from '../db'
import { AppError } from '../errors'
import type { AppEnv } from '../http'
import { LIMITS } from '@pakadle/shared'
import { isBanned } from '../store/bans'
import { getEvent, getEventBackground } from '../store/events'
import { findRegistrationByCode } from '../store/registration'
import { signUpWithDiscord } from '../services/roster'
import { type DiscordAnswer, type DiscordOptions, discordSignIn } from './discord'

export type RegistrationOptions = DiscordOptions

type Result = 'added' | 'already' | 'closed' | 'full' | 'cancelled' | 'failed' | 'unavailable'

// Public: the page a registration link opens, and the round trip through Discord. Players get
// no account and no session; they become a participant waiting for the organizer's approval.
export function registrationRoutes(
  db: Db,
  options: RegistrationOptions,
  handlers: Record<'availability' | 'player', (c: Context, answer: DiscordAnswer) => Response>,
): Hono<AppEnv> {
  const router = new Hono<AppEnv>()
  const discord = discordSignIn(options)
  const page = (code: string, result: Result) => `${options.publicUrl}/#/register/${code}/${result}`

  const refusal = (code: string): Result | null => {
    const registration = findRegistrationByCode(db, code)
    if (!registration || !registration.open) return 'closed'
    if (registration.limit !== null && registration.participants >= registration.limit) return 'full'
    return null
  }

  // The one address Discord sends every player back to; the answer goes to whichever flow sent them.
  router.get('/discord/callback', async (c) => {
    const answer = await discord.finish(c)
    if (answer.purpose !== 'register') {
      return handlers[answer.purpose](c, answer)
    }
    const { code } = answer
    if (!answer.user) {
      return c.redirect(page(code, answer.outcome))
    }
    const refused = refusal(code)
    const registration = findRegistrationByCode(db, code)
    if (refused || !registration) {
      return c.redirect(page(code, refused ?? 'closed'))
    }
    const owner = getEvent(db, registration.event_id)?.owner_id
    if (owner !== undefined && isBanned(db, owner, answer.user.id)) {
      return c.redirect(page(code, 'unavailable'))
    }
    const name = (answer.user.global_name || answer.user.username).trim().slice(0, LIMITS.name_length)
    const added = signUpWithDiscord(db, registration.event_id, {
      id: answer.user.id,
      name,
      avatar: answer.user.avatar,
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
      waitlist: registration.player_limit !== null && registration.approved >= registration.player_limit,
      discord: options.discord !== null,
      has_background: getEvent(db, registration.event_id)?.has_background ?? false,
      image_focus: [
        getEvent(db, registration.event_id)?.image_focus_x ?? 50,
        getEvent(db, registration.event_id)?.image_focus_y ?? 50,
      ],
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
    })
  })

  router.get('/:code/discord', (c) => {
    const code = c.req.param('code')
    const refused = refusal(code)
    if (refused || !options.discord) {
      return c.redirect(page(code, refused ?? 'failed'))
    }
    return discord.start(c, 'register', code)
  })

  return router
}
