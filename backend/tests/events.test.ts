import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Event } from '../src/types'
import { EVENT, call, setup } from './helpers'

test('an event is white until a color is chosen, and can go back to white', async () => {
  const { app } = setup(0)

  const created = await call<Event>(app, 'POST', '/events', { name: 'Colored', color: 'teal' })
  assert.equal(created.status, 201)
  assert.equal(created.body.color, 'teal')

  const plain = await call<Event>(app, 'GET', `/events/${EVENT}`)
  assert.equal(plain.body.color, null)

  const colored = await call<Event>(app, 'PUT', `/events/${EVENT}`, { color: 'purple' })
  assert.equal(colored.body.color, 'purple')

  const renamed = await call<Event>(app, 'PUT', `/events/${EVENT}`, { name: 'Renamed' })
  assert.equal(renamed.body.color, 'purple', 'saving without a color keeps the current one')

  const white = await call<Event>(app, 'PUT', `/events/${EVENT}`, { color: null })
  assert.equal(white.body.color, null)
})

test('a color outside the palette is refused', async () => {
  const { app } = setup(0)
  const response = await call(app, 'PUT', `/events/${EVENT}`, { color: '#ff0000' })
  assert.equal(response.status, 400)
})
