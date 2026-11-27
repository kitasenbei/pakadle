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

test('an event remembers which part of its image to keep in view', async () => {
  const { app } = setup(0)
  const before = await call<{ image_focus_x: number; image_focus_y: number }>(app, 'GET', `/events/${EVENT}`)
  assert.deepEqual([before.body.image_focus_x, before.body.image_focus_y], [50, 50], 'the centre at first')
  const moved = await call<{ image_focus_x: number; image_focus_y: number }>(app, 'PUT', `/events/${EVENT}`, {
    image_focus_x: 30,
    image_focus_y: 72.5,
  })
  assert.deepEqual([moved.body.image_focus_x, moved.body.image_focus_y], [30, 72.5])
  assert.equal((await call(app, 'PUT', `/events/${EVENT}`, { image_focus_y: 120 })).status, 400)
})
