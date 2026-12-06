import { passwordSchema } from '@pakadle/shared'
import { z } from 'zod'

export const newPasswordSchema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((values) => values.confirm === values.password, {
    error: 'The passwords do not match',
    path: ['confirm'],
  })
