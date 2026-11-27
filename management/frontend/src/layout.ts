import { settings } from './settings'
import type { Match } from './types'

const { cardWidth, headerHeight, rowHeight, columnGap, columnLabelHeight, rowGap, padding } = settings.layout

export const CARD_WIDTH = cardWidth

export function cardHeight(match: Match): number {
  return headerHeight + rowHeight * Math.max(match.slots.length, 1)
}

export interface Point {
  x: number
  y: number
}

export interface Connector {
  key: string
  d: string
  decided: boolean
}

export interface ColumnLabel {
  x: number
  y: number
  label: string
}

export interface StageLayout {
  positions: Map<number, Point>
  connectors: Connector[]
  columnLabels: ColumnLabel[]
  // One vertical lane per column of cards, for drawing alternating bands behind them.
  lanes: Array<{ x: number; width: number }>
  labelled: Set<number>
  width: number
  height: number
}

export interface RoundGroup {
  name: string
  depth: number
  matches: Match[]
}

interface Graph {
  feeders: Map<number, Match[]>
  roots: Match[]
  depthOf: (match: Match) => number
}

function buildGraph(matches: Match[]): Graph {
  const byId = new Map(matches.map((match) => [match.id, match]))
  const feeders = new Map<number, Match[]>(matches.map((match) => [match.id, []]))
  const roots: Match[] = []
  for (const match of matches) {
    const targets = new Set(match.advancements.map((rule) => rule.target_match_id).filter((id) => byId.has(id)))
    if (targets.size === 0) {
      roots.push(match)
    }
    for (const target of targets) {
      feeders.get(target)?.push(match)
    }
  }
  const depths = new Map<number, number>()
  const depthOf = (match: Match): number => {
    const known = depths.get(match.id)
    if (known !== undefined) {
      return known
    }
    depths.set(match.id, 0)
    const sources = feeders.get(match.id) ?? []
    const depth = sources.length === 0 ? 0 : Math.max(...sources.map(depthOf)) + 1
    depths.set(match.id, depth)
    return depth
  }
  return { feeders, roots, depthOf }
}

export function layoutStage(matches: Match[]): StageLayout {
  const { feeders, roots, depthOf } = buildGraph(matches)
  const columns = new Map<number, Match[]>()
  for (const match of matches) {
    const depth = depthOf(match)
    columns.set(depth, [...(columns.get(depth) ?? []), match])
  }
  const columnLabels: ColumnLabel[] = []
  const labelled = new Set<number>()
  for (const [depth, column] of columns) {
    const names = new Set(column.map((match) => match.round_name))
    const [label] = [...names]
    if (names.size === 1 && label) {
      columnLabels.push({ x: padding + depth * (cardWidth + columnGap), y: padding, label })
      column.forEach((match) => labelled.add(match.id))
    }
  }
  const top = padding + (columnLabels.length > 0 ? columnLabelHeight : 0)

  const centres = new Map<number, number>()
  let cursor: number = top

  const place = (match: Match): number => {
    const known = centres.get(match.id)
    if (known !== undefined) {
      return known
    }
    const height = cardHeight(match)
    const sources = feeders.get(match.id) ?? []
    let centre: number
    if (sources.length === 0) {
      centre = cursor + height / 2
      cursor += height + rowGap
    } else {
      centres.set(match.id, 0)
      const placed = sources.map(place)
      centre = placed.reduce((sum, value) => sum + value, 0) / placed.length
    }
    centres.set(match.id, centre)
    return centre
  }
  roots.forEach(place)
  matches.forEach(place)

  const positions = new Map<number, Point>()
  for (const [depth, column] of columns) {
    let floor: number = top
    for (const match of [...column].sort((a, b) => (centres.get(a.id) ?? 0) - (centres.get(b.id) ?? 0))) {
      const height = cardHeight(match)
      const y = Math.max((centres.get(match.id) ?? 0) - height / 2, floor)
      positions.set(match.id, { x: padding + depth * (cardWidth + columnGap), y })
      floor = y + height + rowGap
    }
  }

  const connectors: Connector[] = []
  for (const match of matches) {
    const source = positions.get(match.id)
    for (const targetId of new Set(match.advancements.map((rule) => rule.target_match_id))) {
      const target = positions.get(targetId)
      const targetMatch = matches.find((candidate) => candidate.id === targetId)
      if (!source || !target || !targetMatch) {
        continue
      }
      const startX = source.x + cardWidth
      const startY = source.y + cardHeight(match) / 2
      const endY = target.y + cardHeight(targetMatch) / 2
      const midX = (startX + target.x) / 2
      connectors.push({
        key: `${match.id}-${targetId}`,
        d: `M${startX} ${startY} H${midX} V${endY} H${target.x}`,
        decided: match.is_completed,
      })
    }
  }

  let width: number = padding
  let height: number = padding
  for (const match of matches) {
    const position = positions.get(match.id)
    if (position) {
      width = Math.max(width, position.x + cardWidth + padding)
      height = Math.max(height, position.y + cardHeight(match) + padding)
    }
  }
  const depths = Math.max(0, ...columns.keys()) + 1
  const lanes = Array.from({ length: columns.size === 0 ? 0 : depths }, (_, depth) => {
    const x = Math.max(0, padding + depth * (cardWidth + columnGap) - columnGap / 2)
    const right = Math.min(width, padding + depth * (cardWidth + columnGap) + cardWidth + columnGap / 2)
    return { x, width: right - x }
  })
  return { positions, connectors, columnLabels, lanes, labelled, width, height }
}

export function groupByRound(matches: Match[]): RoundGroup[] {
  const { depthOf } = buildGraph(matches)
  const groups = new Map<string, RoundGroup>()
  for (const match of matches) {
    const depth = depthOf(match)
    const name = match.round_name ?? `Round ${depth + 1}`
    const group = groups.get(name)
    if (group) {
      group.matches.push(match)
      group.depth = Math.min(group.depth, depth)
    } else {
      groups.set(name, { name, depth, matches: [match] })
    }
  }
  return [...groups.values()].sort((a, b) => a.depth - b.depth)
}
