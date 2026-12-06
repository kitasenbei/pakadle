import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  EVENT,
  active,
  allMatches,
  call,
  find,
  finish,
  generate,
  playAll,
  seated,
  setup,
  stages,
  target,
  win,
  winner,
} from './helpers'
import type { Match } from '../src/types'

for (const size of [4, 8, 16, 32]) {
  test(`double elimination has a consistent structure for ${size} participants`, async () => {
    const harness = setup(size)
    await generate(harness.app)
    const byName = await stages(harness.app)
    const matches = allMatches(harness.db)

    assert.equal(byName['Winners Bracket']?.total_matches, size - 1)
    assert.equal(byName['Losers Bracket']?.total_matches, size - 2)
    assert.equal(byName['Grand Finals']?.total_matches, 1)

    const inflow = new Map<number, number>()
    for (const match of matches) {
      for (const rule of match.advancements) {
        inflow.set(rule.target_match_id, (inflow.get(rule.target_match_id) ?? 0) + 1)
      }
    }
    for (const match of matches) {
      assert.equal(match.slots.length, 2)
      assert.equal(seated(match).length + (inflow.get(match.id) ?? 0), 2, `entrants of ${match.round_name}`)
    }
    const winners = matches.filter((match) => match.stage_id === byName['Winners Bracket']?.id)
    assert.ok(winners.every((match) => target(match, 2) !== null))
    assert.ok(matches.every((match) => !match.is_bye))
  })
}

test('the first round pairs the first entry against the last', async () => {
  const harness = setup(8)
  await generate(harness.app)
  const firstRound = allMatches(harness.db).filter((match) => match.round_name === 'Round of 8')
  assert.deepEqual(firstRound.map(seated), [
    [1, 8],
    [2, 7],
    [3, 6],
    [4, 5],
  ])
})

test('a result seats the winner and the loser in their next matches', async () => {
  const harness = setup(4)
  await generate(harness.app)
  const first = allMatches(harness.db)[0]!
  const response = await call<{ progression: { advanced: unknown[] } }>(harness.app, 'PUT', `/matches/${first.id}`, {
    match_status: 'completed',
    slots: [
      { slot: 0, placing: 1, score: 3 },
      { slot: 1, score: 1.5 },
    ],
  })
  assert.equal(response.status, 200)
  assert.equal(response.body.progression.advanced.length, 2)

  const updated = find(harness.db, first.id)
  assert.deepEqual(
    updated.slots.map((slot) => [slot.placing, slot.score]),
    [
      [1, 3],
      [2, 1.5],
    ],
  )
  assert.deepEqual(seated(find(harness.db, target(first, 1)!)), [seated(first)[0]])
  assert.deepEqual(seated(find(harness.db, target(first, 2)!)), [seated(first)[1]])
})

test('the winners bracket champion winning the grand final ends the event without a rematch', async () => {
  const harness = setup(8)
  await generate(harness.app)
  await playAll(harness)

  const byName = await stages(harness.app)
  assert.ok(Object.values(byName).every((stage) => stage.is_completed))
  assert.equal(byName['Grand Finals']?.total_matches, 1)
  assert.deepEqual(active(harness.db), [1])
})

test('the losers bracket champion winning the grand final creates exactly one rematch', async () => {
  const harness = setup(8)
  await generate(harness.app)
  const finalsId = (await stages(harness.app))['Grand Finals']!.id
  await playAll(harness, undefined, finalsId)

  const grandFinal = allMatches(harness.db).find((match) => match.stage_id === finalsId)!
  const challenger = Math.max(...seated(grandFinal))
  assert.ok(seated(grandFinal).includes(1))
  await win(harness.app, grandFinal, challenger)
  await win(harness.app, find(harness.db, grandFinal.id), challenger)

  const finals = allMatches(harness.db).filter((match) => match.stage_id === finalsId)
  assert.equal(finals.length, 2)
  const rematch = finals[1]!
  assert.equal(rematch.rematch_of_match_id, grandFinal.id)
  assert.equal(rematch.round_name, 'Grand Finals Reset')
  assert.deepEqual(seated(rematch), seated(grandFinal))
  assert.equal(active(harness.db).length, 2)
  assert.equal((await stages(harness.app))['Grand Finals']?.is_completed, false)

  await win(harness.app, rematch, challenger)
  assert.deepEqual(active(harness.db), [challenger])
  assert.equal((await stages(harness.app))['Grand Finals']?.is_completed, true)
})

test('undoing a grand final result removes the rematch', async () => {
  const harness = setup(4)
  await generate(harness.app)
  const finalsId = (await stages(harness.app))['Grand Finals']!.id
  await playAll(harness, undefined, finalsId)
  const grandFinal = allMatches(harness.db).find((match) => match.stage_id === finalsId)!
  await win(harness.app, grandFinal, Math.max(...seated(grandFinal)))
  assert.equal(allMatches(harness.db).filter((match) => match.stage_id === finalsId).length, 2)

  await win(harness.app, find(harness.db, grandFinal.id), 1)
  assert.equal(allMatches(harness.db).filter((match) => match.stage_id === finalsId).length, 1)
  assert.deepEqual(active(harness.db), [1])
})

test('changing the winner of a finished match swaps who advances', async () => {
  const harness = setup(4)
  await generate(harness.app)
  const first = allMatches(harness.db)[0]!
  const [a, b] = seated(first) as [number, number]
  await win(harness.app, first, a)
  await win(harness.app, find(harness.db, first.id), b)

  assert.deepEqual(seated(find(harness.db, target(first, 1)!)), [b])
  assert.deepEqual(seated(find(harness.db, target(first, 2)!)), [a])
})

test('reopening a finished match pulls its participants back out', async () => {
  const harness = setup(4)
  await generate(harness.app)
  const first = allMatches(harness.db)[0]!
  await win(harness.app, first, seated(first)[0]!)
  const response = await call(harness.app, 'PUT', `/matches/${first.id}`, { match_status: 'scheduled' })
  assert.equal(response.status, 200)

  assert.deepEqual(seated(find(harness.db, target(first, 1)!)), [])
  assert.deepEqual(seated(find(harness.db, target(first, 2)!)), [])
})

test('a result cannot change once a later match was played with it', async () => {
  const harness = setup(4)
  await generate(harness.app)
  const first = allMatches(harness.db)[0]!
  await win(harness.app, first, seated(first)[0]!)
  const other = allMatches(harness.db)[1]!
  await win(harness.app, other, seated(other)[0]!)
  const next = find(harness.db, target(first, 1)!)
  await win(harness.app, next, seated(next)[0]!)

  const status = await finish(harness.app, find(harness.db, first.id), [seated(first)[1]!])
  assert.equal(status, 409)
  assert.equal(winner(find(harness.db, first.id)), seated(first)[0])
})

test('a forfeit advances the opponent and is cleared when the match reopens', async () => {
  const harness = setup(4)
  await generate(harness.app)
  const first = allMatches(harness.db)[0]!
  const [forfeiter, opponent] = seated(first) as [number, number]
  const response = await call(harness.app, 'PUT', `/matches/${first.id}`, {
    match_status: 'forfeit',
    slots: [
      { slot: 0, placing: 2, forfeited: true },
      { slot: 1, placing: 1 },
    ],
  })
  assert.equal(response.status, 200)
  const updated = find(harness.db, first.id)
  assert.equal(updated.is_completed, true)
  assert.equal(updated.slots[0]?.forfeited, true)
  assert.deepEqual(seated(find(harness.db, target(first, 1)!)), [opponent])
  assert.deepEqual(seated(find(harness.db, target(first, 2)!)), [forfeiter])

  await call(harness.app, 'PUT', `/matches/${first.id}`, { match_status: 'scheduled' })
  const reopened = find(harness.db, first.id)
  assert.equal(reopened.is_completed, false)
  assert.equal(reopened.slots[0]?.forfeited, false)
})

for (const count of [2, 3, 5, 6, 7, 9, 13]) {
  test(`double elimination with ${count} participants fills the gaps with byes and plays to one champion`, async () => {
    const harness = setup(count)
    await generate(harness.app)
    assert.ok(allMatches(harness.db).some((match) => match.is_bye))

    await playAll(harness)
    const finished = allMatches(harness.db)
    assert.deepEqual(
      finished.filter((match) => !match.is_completed).map((match) => match.round_name),
      [],
    )
    assert.ok(finished.filter((match) => !match.is_bye).every((match) => seated(match).length === 2))
    assert.deepEqual(active(harness.db), [1])
    assert.ok(Object.values(await stages(harness.app)).every((stage) => stage.is_completed))
  })
}

test('a result that fed a bye can still be changed', async () => {
  const harness = setup(3)
  await generate(harness.app)
  const played = allMatches(harness.db).find((match) => !match.is_bye && seated(match).length === 2)!
  const [a, b] = seated(played) as [number, number]
  await win(harness.app, played, a)
  await win(harness.app, find(harness.db, played.id), b)
  assert.equal(winner(find(harness.db, played.id)), b)

  await playAll(harness)
  assert.equal(active(harness.db).length, 1)
})

for (const count of [2, 6, 8, 11]) {
  test(`single elimination with ${count} participants plays to one champion in one stage`, async () => {
    const harness = setup(count)
    await generate(harness.app, 'single_elimination')
    const byName = await stages(harness.app)
    assert.deepEqual(Object.keys(byName), ['Bracket'])
    assert.equal(allMatches(harness.db).filter((match) => !match.is_bye).length, count - 1)

    await playAll(harness)
    assert.deepEqual(active(harness.db), [1])
    assert.equal((await stages(harness.app)).Bracket?.is_completed, true)
  })
}

test('a random draw still places every participant exactly once', async () => {
  const harness = setup(8)
  const response = await call(harness.app, 'POST', `/events/${EVENT}/stages/generate`, {
    format: 'single_elimination',
    placement: 'random',
  })
  assert.equal(response.status, 200)
  const placed = allMatches(harness.db)
    .flatMap(seated)
    .sort((a, b) => a - b)
  assert.deepEqual(placed, [1, 2, 3, 4, 5, 6, 7, 8])
})

test('generation rejects unknown formats and too few participants', async () => {
  const harness = setup(1)
  const tooFew = await call(harness.app, 'POST', `/events/${EVENT}/stages/generate`, { format: 'single_elimination' })
  assert.equal(tooFew.status, 400)
  const unknown = await call(harness.app, 'POST', `/events/${EVENT}/stages/generate`, { format: 'ladder' })
  assert.equal(unknown.status, 400)
})

test('a participant counts as placed only once seated in a match', async () => {
  const harness = setup(4)
  const list = () =>
    call<{ participants: Array<{ id: number; is_placed: boolean }> }>(
      harness.app,
      'GET',
      `/events/${EVENT}/participants`,
    )
  assert.ok((await list()).body.participants.every((participant) => !participant.is_placed))
  await generate(harness.app)
  await call(harness.app, 'POST', `/events/${EVENT}/participants`, { name: 'latecomer' })
  assert.deepEqual(
    (await list()).body.participants.map((participant) => participant.is_placed),
    [true, true, true, true, false],
  )
})

test('a cancelled match sends on whoever it placed first and nobody waits for the rest', async () => {
  const { app, db } = setup(16)
  await generate(app, 'single_elimination')
  const round = allMatches(db).filter((match) => match.round_name === 'Round of 16')
  const next = (match: Match) => target(match, 1) as number
  const upper = round.filter((match) => next(match) === next(round[0] as Match))
  const lower = round.filter((match) => next(match) === next(round.at(-1) as Match))
  const [played, walkover] = upper as [Match, Match]
  const [dropped, alone] = lower as [Match, Match]
  const first = (match: Match) => seated(match)[0] as number

  await win(app, played, first(played))
  const withWinner = await call(app, 'PUT', `/matches/${walkover.id}`, {
    match_status: 'cancelled',
    slots: [{ slot: 0, placing: 1 }],
  })
  assert.equal(withWinner.status, 200)
  assert.equal((await call(app, 'PUT', `/matches/${dropped.id}`, { match_status: 'cancelled' })).status, 200)
  await win(app, alone, first(alone))

  assert.deepEqual(seated(find(db, next(played))).sort(), [first(played), first(walkover)].sort())
  const unopposed = find(db, next(dropped))
  assert.ok(unopposed.is_bye && unopposed.is_completed, 'the match after a cancelled one is not waited on')
  assert.deepEqual(seated(find(db, target(unopposed, 1) as number)), [first(alone)])
  const playing = active(db)
  for (const out of [...seated(dropped), seated(walkover)[1] as number]) {
    assert.ok(!playing.includes(out), `participant ${out} is out`)
  }
  assert.ok(playing.includes(first(walkover)))

  assert.equal((await call(app, 'PUT', `/matches/${dropped.id}`, { match_status: 'scheduled' })).status, 200)
  assert.ok(!find(db, next(dropped)).is_bye, 'reopening the cancelled match brings its next match back')
  assert.deepEqual(seated(find(db, target(unopposed, 1) as number)), [])
  assert.deepEqual(
    seated(dropped).filter((id) => !active(db).includes(id)),
    [],
  )
})

test('a bye has no result to cancel', async () => {
  const { app, db } = setup(3)
  await generate(app, 'single_elimination')
  const bye = allMatches(db).find((match) => match.is_bye) as Match
  const before = JSON.stringify(allMatches(db))
  assert.equal((await call(app, 'PUT', `/matches/${bye.id}`, { match_status: 'cancelled' })).status, 409)
  assert.equal(JSON.stringify(allMatches(db)), before)
})
