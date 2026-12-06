import { Avatar, Body1Strong, makeStyles, tokens } from '@fluentui/react-components'
import {
  DndContext,
  type DragEndEvent,
  type DragStartEvent,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { type ReactNode, useMemo, useState } from 'react'
import type { Match, SwapResult } from '@pakadle/shared'
import { useNotify } from '../../hooks/useNotify'
import { type SideRef, firstRoundIds, parseSideId, sideBlock } from './swapRules'
import { SwapContext, type SwapState } from './useSwapSide'

const useStyles = makeStyles({
  chip: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalM}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow16,
    cursor: 'grabbing',
  },
})

const names = (ids: number[], matches: Match[]) => {
  const byId = new Map(
    matches.flatMap((match) =>
      match.slots.flatMap((slot) =>
        slot.participant_id === null ? [] : [[slot.participant_id, slot.participant_name] as const],
      ),
    ),
  )
  return ids.map((id) => byId.get(id) ?? 'Someone')
}

function Bold({ items }: { items: string[] }) {
  return (
    <>
      {items.map((item, index) => (
        <span key={item}>
          {index > 0 && (index === items.length - 1 ? ' and ' : ', ')}
          <strong>{item}</strong>
        </span>
      ))}
    </>
  )
}

export interface SwapProviderProps {
  matches: Match[]
  onSwap: (from: SideRef, to: SideRef) => Promise<SwapResult>
  children: ReactNode
}

// Lets organizers drag players between first-round sides. A drop swaps the two players, or moves
// one onto a free side, straight away; the notification that follows can undo it.
export function SwapProvider({ matches, onSwap, children }: SwapProviderProps) {
  const styles = useStyles()
  const notify = useNotify()
  const [dragging, setDragging] = useState<SideRef | null>(null)
  const [pending, setPending] = useState<Set<string>>(() => new Set())
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // A press and hold picks a player up on a phone, so a plain swipe still scrolls the bracket.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  )
  const state = useMemo<SwapState>(
    () => ({
      matches: new Map(matches.map((match) => [match.id, match])),
      firstRound: firstRoundIds(matches),
      dragging,
      pending,
    }),
    [matches, dragging, pending],
  )
  const moving = dragging ? state.matches.get(dragging.match_id)?.slots[dragging.slot] : undefined

  const report = (from: SideRef, to: SideRef, result: SwapResult, mover: string, other: string | null) => {
    const changes = [
      ...(result.forwarded.length > 0
        ? [{ who: names(result.forwarded, matches), text: 'no opponent now and will be forwarded' }]
        : []),
      ...(result.unforwarded.length > 0
        ? [{ who: names(result.unforwarded, matches), text: 'an opponent again' }]
        : []),
    ]
    notify.success(
      <span>
        {other ? (
          <>
            Swapped <strong>{mover}</strong> and <strong>{other}</strong>.
          </>
        ) : (
          <>
            Moved <strong>{mover}</strong> to an empty side.
          </>
        )}
        {changes.map((change) => (
          <span key={change.text}>
            {' '}
            <Bold items={change.who} /> {change.who.length === 1 ? 'has' : 'have'} {change.text}.
          </span>
        ))}
      </span>,
      { label: 'Undo', onClick: () => void run(to, from).catch(notify.error) },
    )
  }

  // Marks both sides busy until the swap is done and the bracket shows where everyone now is.
  const run = (from: SideRef, to: SideRef) => {
    const ids = [`${from.match_id}:${from.slot}`, `${to.match_id}:${to.slot}`]
    setPending((current) => new Set([...current, ...ids]))
    return onSwap(from, to).finally(() =>
      setPending((current) => new Set([...current].filter((id) => !ids.includes(id)))),
    )
  }

  const onDragStart = (event: DragStartEvent) => setDragging(parseSideId(String(event.active.id)))

  const onDragEnd = (event: DragEndEvent) => {
    setDragging(null)
    if (!event.over || event.over.id === event.active.id) return
    const from = parseSideId(String(event.active.id))
    const to = parseSideId(String(event.over.id))
    const target = state.matches.get(to.match_id)
    if (!target || sideBlock(target, state.firstRound)) return
    const mover = state.matches.get(from.match_id)?.slots[from.slot]?.participant_name ?? 'Someone'
    const other = target.slots[to.slot]?.participant_name ?? null
    run(from, to)
      .then((result) => report(from, to, result, mover, other))
      .catch(notify.error)
  }

  return (
    <SwapContext.Provider value={state}>
      <DndContext
        sensors={sensors}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragCancel={() => setDragging(null)}
      >
        {children}
        <DragOverlay dropAnimation={null}>
          {moving?.participant_name ? (
            <span className={styles.chip}>
              <Avatar
                size={24}
                name={moving.participant_name}
                image={moving.avatar_url ? { src: moving.avatar_url, alt: '' } : undefined}
                aria-hidden
              />
              <Body1Strong>{moving.participant_name}</Body1Strong>
            </span>
          ) : null}
        </DragOverlay>
      </DndContext>
    </SwapContext.Provider>
  )
}
