import { useDraggable, useDroppable } from '@dnd-kit/core'
import { createContext, useContext } from 'react'
import type { Match, MatchSlot } from '@pakadle/shared'
import { type SideRef, sideBlock, sideId } from './swapRules'

export interface SwapState {
  matches: Map<number, Match>
  firstRound: Set<number>
  dragging: SideRef | null
  // Sides of a swap that was sent but whose new positions haven't arrived yet.
  pending: Set<string>
}

export const SwapContext = createContext<SwapState | null>(null)

export interface SwapSide {
  setNodeRef: (element: HTMLElement | null) => void
  handleProps: Record<string, unknown>
  canDrag: boolean
  // While a player is being dragged: whether this side can take them, and why not.
  active: boolean
  isOver: boolean
  blocked: string | null
  isSource: boolean
  pending: boolean
}

const INERT: SwapSide = {
  setNodeRef: () => undefined,
  handleProps: {},
  canDrag: false,
  active: false,
  isOver: false,
  blocked: null,
  isSource: false,
  pending: false,
}

export function useSwapSide(match: Match, slot: MatchSlot): SwapSide {
  const state = useContext(SwapContext)
  const id = sideId(match, slot)
  const blocked = state ? sideBlock(match, state.firstRound) : 'off'
  const pending = state?.pending.has(id) ?? false
  const canDrag = state !== null && blocked === null && slot.participant_id !== null && !pending
  const draggable = useDraggable({ id, disabled: !canDrag })
  const droppable = useDroppable({ id, disabled: state === null })
  if (!state) return INERT
  const isSource = state.dragging?.match_id === match.id && state.dragging.slot === slot.slot
  return {
    setNodeRef: (element) => {
      draggable.setNodeRef(element)
      droppable.setNodeRef(element)
    },
    handleProps: canDrag ? { ...draggable.attributes, ...draggable.listeners } : {},
    canDrag,
    active: state.dragging !== null,
    isOver: droppable.isOver && !isSource,
    blocked,
    isSource,
    pending,
  }
}
