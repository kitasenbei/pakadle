import { Field } from '@fluentui/react-components'
import { LIMITS } from '@pakadle/shared'
import { useFormContext, useWatch } from 'react-hook-form'
import { FormSecretInput } from '../../components/FormFields'

interface NewPassword {
  password: string
  confirm: string
}

// Problems show once there is something to judge: an empty field is not yet too short or mismatched.
export function NewPasswordFields({ disabled, autoFocus }: { disabled: boolean; autoFocus?: boolean }) {
  const { control, formState, trigger } = useFormContext<NewPassword>()
  const [password, confirm] = useWatch({ control, name: ['password', 'confirm'] })
  const short = password !== '' ? formState.errors.password?.message : undefined
  const mismatch = confirm !== '' ? formState.errors.confirm?.message : undefined
  return (
    <>
      <Field
        label="New password"
        hint={`At least ${LIMITS.password_min} characters`}
        validationState={short ? 'error' : 'none'}
        validationMessage={short}
      >
        <FormSecretInput
          control={control}
          name="password"
          onValueChange={() => confirm !== '' && void trigger('confirm')}
          label="password"
          disabled={disabled}
          autoComplete="new-password"
          autoFocus={autoFocus}
        />
      </Field>
      <Field label="Confirm password" validationState={mismatch ? 'error' : 'none'} validationMessage={mismatch}>
        <FormSecretInput
          control={control}
          name="confirm"
          label="repeated password"
          disabled={disabled}
          autoComplete="new-password"
        />
      </Field>
    </>
  )
}
