import type { Db } from '../db'

export interface FormatOption {
  key: string
  label: string
  help: string
  min: number
  max: number
  default: number
}

export interface BuildContext {
  db: Db
  eventId: number
  participantIds: number[]
  options: Record<string, number>
}

export interface FormatDefinition {
  id: string
  label: string
  description: string
  options: FormatOption[]
  validate?: (options: Record<string, number>) => string | null
  build: (context: BuildContext) => void
}

export function at<T>(items: T[], index: number): T {
  const item = items[index]
  if (item === undefined) {
    throw new Error(`Structure index ${index} out of range`)
  }
  return item
}

export function nextPowerOfTwo(value: number): number {
  let size = 1
  while (size < value) {
    size *= 2
  }
  return size
}
