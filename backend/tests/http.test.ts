import assert from 'node:assert/strict'
import test from 'node:test'
import { createSite } from '../src/site'
import { TOKEN, call, setup } from './helpers'

test('every response from the site carries the security headers', async () => {
  const harness = setup(0)
  const site = createSite(harness.db, { staticDir: null, build: 'abc1234' })
  const response = await site.request('/healthz')
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(response.headers.get('x-frame-options'), 'SAMEORIGIN')
  assert.ok(response.headers.get('x-request-id'))
})

test('a body that is not JSON is refused with a reason, not a crash', async () => {
  const { app } = setup(0)
  const response = await app.request('/api/events', {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: '{ not json',
  })
  assert.equal(response.status, 400)
  assert.ok(((await response.json()) as { detail?: string }).detail)
})

test('a body that breaks the rules names the field', async () => {
  const { app } = setup(0)
  const response = await call<{ detail: string }>(app, 'POST', '/events', { name: '' })
  assert.equal(response.status, 400)
  assert.match(response.body.detail, /^name: /)
})

test('a form posted from another site is refused', async () => {
  const { app } = setup(0)
  const response = await app.request('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://elsewhere.example' },
    body: 'handle=a&password=b',
  })
  assert.equal(response.status, 403)
})
