import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Match } from '../src/types'
import { EVENT, active, allMatches, call, find, generate, playAll, seated, setup, stages, winner } from './helpers'

test('free-for-all heats advance the top finishers until one final remains', async () => {
  const harness = setup(16)
  await generate(harness.app, 'free_for_all', { sides: 4, advance: 2 })
  const matches = allMatches(harness.db)
  assert.deepEqual(
    matches.map((match) => [match.round_name, match.slots.length]),
    [
      ['Round 1', 4],
      ['Round 1', 4],
      ['Round 1', 4],
      ['Round 1', 4],
      ['Semifinals', 4],
      ['Semifinals', 4],
      ['Final', 4],
    ],
  )
  assert.ok(matches.slice(0, 4).every((match) => seated(match).length === 4 && match.advancements.length === 2))

  await playAll(harness)
  const final = allMatches(harness.db).at(-1)!
  assert.deepEqual(final.slots.map((slot) => slot.placing).sort(), [1, 2, 3, 4])
  assert.equal(winner(final), 1)
  assert.deepEqual(active(harness.db), [1])
  assert.equal((await stages(harness.app)).Heats?.is_completed, true)
})

for (const [count, sides, advance] of [
  [10, 4, 2],
  [7, 3, 1],
  [5, 8, 4],
  [23, 6, 3],
] as const) {
  test(`free-for-all with ${count} participants, ${sides} sides and ${advance} advancing plays to one champion`, async () => {
    const harness = setup(count)
    await generate(harness.app, 'free_for_all', { sides, advance })
    const placed = allMatches(harness.db)
      .flatMap(seated)
      .sort((a, b) => a - b)
    assert.deepEqual(
      placed,
      Array.from({ length: count }, (_, index) => index + 1),
    )

    await playAll(harness)
    assert.deepEqual(
      allMatches(harness.db).filter((match) => !match.is_completed),
      [],
    )
    assert.deepEqual(active(harness.db), [1])
  })
}

test('free-for-all options are validated', async () => {
  const harness = setup(8)
  const generateWith = (options: Record<string, unknown>) =>
    call(harness.app, 'POST', `/events/${EVENT}/stages/generate`, { format: 'free_for_all', options })
  assert.equal((await generateWith({ sides: 4, advance: 3 })).status, 400)
  assert.equal((await generateWith({ sides: 2, advance: 1 })).status, 400)
  assert.equal((await generateWith({ sides: 4.5, advance: 1 })).status, 400)
  assert.equal((await generateWith({})).status, 200)
})

test('a hand-made match can have any number of sides with full placings', async () => {
  const harness = setup(5)
  const stage = await call<{ id: number }>(harness.app, 'POST', `/events/${EVENT}/stages`, { name: 'Showdown' })
  assert.equal(stage.status, 201)
  const created = await call<Match>(harness.app, 'POST', `/stages/${stage.body.id}/matches`, {
    round_name: 'Five-way',
    slot_count: 5,
    participant_ids: [1, 2, 3, 4, 5],
  })
  assert.equal(created.status, 201)
  assert.equal(created.body.slots.length, 5)

  const ranked = await call(harness.app, 'PUT', `/matches/${created.body.id}`, {
    match_status: 'completed',
    slots: [
      { slot: 0, placing: 3 },
      { slot: 1, placing: 1 },
      { slot: 2, placing: 2 },
      { slot: 3, placing: 4 },
    ],
  })
  assert.equal(ranked.status, 200)
  assert.deepEqual(
    find(harness.db, created.body.id).slots.map((slot) => slot.placing),
    [3, 1, 2, 4, 5],
  )

  const put = (body: unknown) => call(harness.app, 'PUT', `/matches/${created.body.id}`, body)
  assert.equal((await put({ slots: [{ slot: 0, placing: 1 }] })).status, 400)
  assert.equal((await put({ slots: [{ slot: 0, placing: 6 }] })).status, 400)
  assert.equal((await put({ slots: [{ slot: 0, participant_id: 2 }] })).status, 400)
  assert.equal((await put({ slots: [{ slot: 7, participant_id: 2 }] })).status, 400)
  assert.equal((await put({ slot_count: 3 })).status, 400)

  const grown = await put({ slot_count: 6 })
  assert.equal(grown.status, 200)
  assert.equal(find(harness.db, created.body.id).slots.length, 6)
})

test('a match cannot seat a participant from another event', async () => {
  const harness = setup(4)
  const other = await call<{ id: number }>(harness.app, 'POST', '/events', { name: 'Other' })
  const outsider = await call<{ id: number }>(harness.app, 'POST', `/events/${other.body.id}/participants`, {
    name: 'outsider',
  })
  await generate(harness.app)
  const first = allMatches(harness.db)[0]!
  const response = await call(harness.app, 'PUT', `/matches/${first.id}`, {
    slots: [{ slot: 0, participant_id: outsider.body.id }],
  })
  assert.equal(response.status, 400)
})

test('a hand-made match needs at least one participant', async () => {
  const harness = setup(2)
  const stage = await call<{ id: number }>(harness.app, 'POST', `/events/${EVENT}/stages`, { name: 'Manual' })
  const create = (body: unknown) => call(harness.app, 'POST', `/stages/${stage.body.id}/matches`, body)
  assert.equal((await create({ slot_count: 2 })).status, 400)
  assert.equal((await create({ slot_count: 2, participant_ids: [null, null] })).status, 400)
  assert.equal((await create({ slot_count: 2, participant_ids: [1, null] })).status, 201)
  assert.equal(allMatches(harness.db).length, 1)
})

test('a generated bracket takes no hand-made matches', async () => {
  const harness = setup(4)
  await generate(harness.app, 'single_elimination')
  const bracket = Object.values(await stages(harness.app))[0]!
  const before = allMatches(harness.db).length
  const create = await call(harness.app, 'POST', `/stages/${bracket.id}/matches`, {
    slot_count: 2,
    participant_ids: [1, 2],
  })
  assert.equal(create.status, 409)
  assert.equal(allMatches(harness.db).length, before, 'nothing was added')
})
