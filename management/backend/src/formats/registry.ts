import { AppError } from '../errors'
import { doubleElimination, singleElimination } from './elimination'
import { freeForAll } from './freeForAll'
import type { FormatDefinition } from './types'

export const FORMATS: FormatDefinition[] = [doubleElimination, singleElimination, freeForAll]

export function getFormat(id: string): FormatDefinition {
  const format = FORMATS.find((candidate) => candidate.id === id)
  if (!format) {
    throw new AppError(400, `Unknown format "${id}"`)
  }
  return format
}

export function resolveOptions(format: FormatDefinition, input: Record<string, unknown>): Record<string, number> {
  const options: Record<string, number> = {}
  for (const option of format.options) {
    const value = input[option.key] ?? option.default
    if (typeof value !== 'number' || !Number.isInteger(value) || value < option.min || value > option.max) {
      throw new AppError(400, `${option.label} must be a whole number from ${option.min} to ${option.max}`)
    }
    options[option.key] = value
  }
  const problem = format.validate?.(options) ?? null
  if (problem !== null) {
    throw new AppError(400, problem)
  }
  return options
}
