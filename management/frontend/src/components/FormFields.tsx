import { Input, type InputProps, Textarea, type TextareaProps } from '@fluentui/react-components'
import { type Control, type FieldPath, type FieldValues, useController } from 'react-hook-form'
import { SecretInput } from '../features/auth/AuthCard'

// Fluent's inputs keep their own copy of the value, so they are bound as controlled inputs: with
// register() a reset or a starting value would never reach the screen.

interface Bound<T extends FieldValues, TOut extends FieldValues> {
  control: Control<T, unknown, TOut>
  name: FieldPath<T>
  onValueChange?: (value: string) => void
}

function useBound<T extends FieldValues, TOut extends FieldValues>({ control, name, onValueChange }: Bound<T, TOut>) {
  const { field } = useController({ control, name })
  return {
    name: field.name,
    ref: field.ref,
    value: (field.value as string | undefined) ?? '',
    onBlur: field.onBlur,
    onChange: (_: unknown, data: { value: string }) => {
      field.onChange(data.value)
      onValueChange?.(data.value)
    },
  }
}

export function FormInput<T extends FieldValues, TOut extends FieldValues = T>({
  control,
  name,
  onValueChange,
  ...props
}: Bound<T, TOut> & Omit<InputProps, 'name' | 'value' | 'onChange' | 'onBlur'>) {
  return <Input {...props} {...useBound({ control, name, onValueChange })} />
}

export function FormTextarea<T extends FieldValues, TOut extends FieldValues = T>({
  control,
  name,
  onValueChange,
  ...props
}: Bound<T, TOut> & Omit<TextareaProps, 'name' | 'value' | 'onChange' | 'onBlur'>) {
  return <Textarea {...props} {...useBound({ control, name, onValueChange })} />
}

export function FormSecretInput<T extends FieldValues, TOut extends FieldValues = T>({
  control,
  name,
  onValueChange,
  ...props
}: Bound<T, TOut> &
  Omit<InputProps, 'name' | 'value' | 'onChange' | 'onBlur' | 'type' | 'contentAfter'> & { label: string }) {
  return <SecretInput {...props} {...useBound({ control, name, onValueChange })} />
}
