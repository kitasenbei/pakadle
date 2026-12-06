export * from '@pakadle/shared'

export interface ProgressionResult {
  advanced: Array<{ participant_id: number; placing: number; target_match_id: number }>
  rematch_created: boolean
  rematch_match_id: number | null
}
