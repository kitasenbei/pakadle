import { Button, Card, Input, type InputProps, mergeClasses } from '@fluentui/react-components'
import { EyeOffRegular, EyeRegular } from '@fluentui/react-icons'
import { type SubmitEvent, type ReactNode, type Ref, useState } from 'react'
import { useAuthStyles } from './styles'

export function AuthCard({
  children,
  wide = false,
  onSubmit,
}: {
  children: ReactNode
  wide?: boolean
  onSubmit: (event: SubmitEvent) => void
}) {
  const styles = useAuthStyles()
  return (
    <main className={styles.screen}>
      <Card className={mergeClasses(styles.card, wide && styles.wide)}>
        <form className={styles.form} onSubmit={onSubmit}>
          {children}
        </form>
      </Card>
    </main>
  )
}

export function SecretInput(
  props: Omit<InputProps, 'type' | 'contentAfter'> & { label: string; ref?: Ref<HTMLInputElement> },
) {
  const styles = useAuthStyles()
  const [visible, setVisible] = useState(false)
  const { label, ...input } = props
  return (
    <Input
      {...input}
      type={visible ? 'text' : 'password'}
      input={{ className: styles.input }}
      contentAfter={
        <Button
          appearance="transparent"
          size="small"
          icon={visible ? <EyeOffRegular /> : <EyeRegular />}
          aria-label={visible ? `Hide ${label}` : `Show ${label}`}
          aria-pressed={visible}
          onClick={() => setVisible((current) => !current)}
        />
      }
    />
  )
}
