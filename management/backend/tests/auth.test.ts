import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Hono } from 'hono'
import type { AppEnv } from '../src/http'
import { PASSWORD, TOKEN, call, createAccount, setup } from './helpers'

async function post(app: Hono<AppEnv>, path: string, body: unknown, cookie?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (cookie) headers.Cookie = cookie
  const response = await app.request(`/api${path}`, { method: 'POST', headers, body: JSON.stringify(body) })
  const setCookie = response.headers.get('set-cookie') ?? ''
  const session = /pm_session=([^;]*)/.exec(setCookie)?.[1] ?? null
  return { status: response.status, body: (await response.json()) as { detail?: string }, setCookie, session }
}

async function me(app: Hono<AppEnv>, cookie: string): Promise<number> {
  return (await app.request('/api/auth/me', { headers: { Cookie: cookie } })).status
}

test('people sign in with their handle and password, into an HttpOnly, Secure, SameSite cookie', async () => {
  const { app } = setup(0)
  await createAccount(app, { name: 'Olga' })

  const signedIn = await post(app, '/auth/login', { handle: 'olga', password: PASSWORD })
  assert.equal(signedIn.status, 200)
  assert.match(signedIn.setCookie, /HttpOnly/)
  assert.match(signedIn.setCookie, /Secure/)
  assert.match(signedIn.setCookie, /SameSite=Strict/)
  assert.equal(await me(app, `pm_session=${signedIn.session}`), 200)

  assert.doesNotMatch(signedIn.setCookie, /Expires=/, 'without remember, the cookie ends with the browser')
  const remembered = await post(app, '/auth/login', { handle: 'Olga', password: PASSWORD, remember: true })
  const expires = Date.parse(/Expires=([^;]+)/.exec(remembered.setCookie)?.[1] ?? '')
  assert.ok(expires - Date.now() > 29 * 24 * 60 * 60 * 1000, 'remember keeps it for a month')

  const wrong = await post(app, '/auth/login', { handle: 'Olga', password: 'not the password' })
  const nobody = await post(app, '/auth/login', { handle: 'Nobody', password: PASSWORD })
  assert.deepEqual(
    [wrong.status, wrong.body.detail, nobody.status, nobody.body.detail],
    [401, 'Wrong handle or password', 401, 'Wrong handle or password'],
    'a wrong handle and a wrong password look the same',
  )

  const out = await post(app, '/auth/logout', {}, `pm_session=${signedIn.session}`)
  assert.equal(out.status, 200)
  assert.equal(await me(app, `pm_session=${signedIn.session}`), 401, 'signing out ends the session on the server')
})

test('repeated wrong passwords are slowed down, even before a right one', async () => {
  const { app } = setup(0)
  await createAccount(app, { name: 'Olga' })
  for (let attempt = 0; attempt < 5; attempt++) {
    assert.equal((await post(app, '/auth/login', { handle: 'Olga', password: `guess ${attempt}` })).status, 401)
  }
  assert.equal((await post(app, '/auth/login', { handle: 'Olga', password: PASSWORD })).status, 429)
})

test('a setup link names its account, works once and then is gone', async () => {
  const { app } = setup(0)
  const created = await call<{ setup: { code: string } }>(app, 'POST', '/users', { name: 'Rex' })
  const code = created.body.setup.code

  const shown = await app.request(`/api/auth/setup/${code}`)
  assert.deepEqual([shown.status, await shown.json()], [200, { handle: 'Rex' }])

  assert.equal((await post(app, '/auth/setup', { code, password: 'short' })).status, 400)
  const used = await post(app, '/auth/setup', { code, password: PASSWORD })
  assert.equal(used.status, 200)
  assert.equal(await me(app, `pm_session=${used.session}`), 200, 'choosing a password signs you in')

  assert.equal((await app.request(`/api/auth/setup/${code}`)).status, 404)
  assert.equal((await post(app, '/auth/setup', { code, password: 'another long password' })).status, 404)
})

test('an expired setup link no longer works', async () => {
  const { app, db } = setup(0)
  const created = await call<{ user: { id: number }; setup: { code: string } }>(app, 'POST', '/users', { name: 'Rex' })
  db.$client
    .prepare("UPDATE users SET setup_expires_at = '2000-01-01T00:00:00.000Z' WHERE id = ?")
    .run(created.body.user.id)
  assert.equal((await post(app, '/auth/setup', { code: created.body.setup.code, password: PASSWORD })).status, 404)
})

test('a reset link signs the person out and their old password stops working', async () => {
  const { app } = setup(0)
  const olga = await createAccount(app, { name: 'Olga' })
  const reset = await call<{ setup: { code: string } }>(app, 'POST', `/users/${olga.body.user.id}/setup`)
  assert.equal(reset.status, 200)
  assert.equal(await me(app, `pm_session=${olga.body.token}`), 401)
  assert.equal((await post(app, '/auth/login', { handle: 'Olga', password: PASSWORD })).status, 401)
  assert.equal((await post(app, '/auth/setup', { code: reset.body.setup.code, password: PASSWORD })).status, 200)
  assert.equal((await post(app, '/auth/login', { handle: 'Olga', password: PASSWORD })).status, 200)
})

test('the main account can sign in with its recovery key, and set a password to use instead', async () => {
  const { app } = setup(0)
  assert.equal((await post(app, '/auth/recover', { key: 'wrong' })).status, 401)
  const recovered = await post(app, '/auth/recover', { key: TOKEN })
  assert.equal(recovered.status, 200)
  const cookie = `pm_session=${recovered.session}`

  const before = await app.request('/api/auth/me', { headers: { Cookie: cookie } })
  assert.equal(((await before.json()) as { has_password: boolean }).has_password, false)

  const set = await app.request('/api/auth/password', {
    method: 'PUT',
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: PASSWORD }),
  })
  assert.equal(set.status, 200)
  assert.equal((await post(app, '/auth/login', { handle: 'Main account', password: PASSWORD })).status, 200)
  assert.equal((await call(app, 'POST', '/users/1/setup')).status, 400, 'nobody hands out a link to the main account')
})

test('changing a password needs the current one and signs out your other sessions', async () => {
  const { app } = setup(0)
  const olga = await createAccount(app, { name: 'Olga' })
  const elsewhere = (await post(app, '/auth/login', { handle: 'Olga', password: PASSWORD })).session
  const change = (body: unknown) =>
    app.request('/api/auth/password', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${olga.body.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })

  assert.equal((await change({ password: 'a brand new password' })).status, 403)
  assert.equal((await change({ current: 'wrong', password: 'a brand new password' })).status, 403)
  assert.equal((await change({ current: PASSWORD, password: 'a brand new password' })).status, 200)

  assert.equal(await me(app, `pm_session=${olga.body.token}`), 200, 'this session stays')
  assert.equal(await me(app, `pm_session=${elsewhere}`), 401, 'the others end')
  assert.equal((await post(app, '/auth/login', { handle: 'Olga', password: 'a brand new password' })).status, 200)
})
