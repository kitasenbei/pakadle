import {
  Button,
  Dropdown,
  Field,
  Option,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Tooltip,
} from '@fluentui/react-components'
import { AddRegular } from '@fluentui/react-icons'
import type { EventListItem, GrantInput, GrantScope, Person, Policy } from '@pakadle/shared'
import { defaultGrant, grantReady } from './grants'
import { useState } from 'react'
import { vocabulary } from '../../vocabulary'
import { useSession } from '../auth/session'
import { useAccessStyles } from './styles'

interface GrantFieldsProps {
  value: GrantInput
  policies: Policy[]
  events: EventListItem[]
  disabled: boolean
  onChange: (value: GrantInput) => void
}

export function GrantFields({ value, policies, events, disabled, onChange }: GrantFieldsProps) {
  const { scopes } = useSession().meta
  const policy = policies.find((candidate) => candidate.id === value.policy_id)
  const scope = scopes.find((candidate) => candidate.id === value.scope)
  const event = events.find((candidate) => candidate.id === value.event_id)

  return (
    <>
      <Field label={vocabulary.policy.One}>
        <Dropdown
          value={policy?.name ?? ''}
          selectedOptions={[String(value.policy_id)]}
          disabled={disabled}
          onOptionSelect={(_, data) => onChange({ ...value, policy_id: Number(data.optionValue) })}
        >
          {policies.map((candidate) => (
            <Option key={candidate.id} value={String(candidate.id)}>
              {candidate.name}
            </Option>
          ))}
        </Dropdown>
      </Field>
      <Field label="Applies to">
        <Dropdown
          value={scope?.label ?? ''}
          selectedOptions={[value.scope]}
          disabled={disabled}
          onOptionSelect={(_, data) =>
            onChange({ ...value, scope: (data.optionValue as GrantScope | undefined) ?? value.scope, event_id: null })
          }
        >
          {scopes.map((candidate) => (
            <Option key={candidate.id} value={candidate.id}>
              {candidate.label}
            </Option>
          ))}
        </Dropdown>
      </Field>
      {value.scope === 'event' && (
        <Field label={vocabulary.event.One}>
          <Dropdown
            placeholder={`Choose an ${vocabulary.event.one}`}
            value={event?.name ?? ''}
            selectedOptions={value.event_id === null ? [] : [String(value.event_id)]}
            disabled={disabled}
            onOptionSelect={(_, data) => onChange({ ...value, event_id: Number(data.optionValue) })}
          >
            {events.map((candidate) => (
              <Option key={candidate.id} value={String(candidate.id)}>
                {candidate.name}
              </Option>
            ))}
          </Dropdown>
        </Field>
      )}
    </>
  )
}

interface AddAccessProps {
  person: Person
  policies: Policy[]
  events: EventListItem[]
  busy: boolean
  onAdd: (grant: GrantInput) => Promise<boolean>
}

export function AddAccess({ person, policies, events, busy, onAdd }: AddAccessProps) {
  const styles = useAccessStyles()
  const [open, setOpen] = useState(false)
  const [grant, setGrant] = useState<GrantInput>(() => defaultGrant(policies))

  return (
    <Popover open={open} onOpenChange={(_, data) => setOpen(data.open)} trapFocus positioning="below-end">
      <PopoverTrigger disableButtonEnhancement>
        <Tooltip content={`Give ${person.name} more access`} relationship="label">
          <Button appearance="subtle" icon={<AddRegular />} disabled={busy} />
        </Tooltip>
      </PopoverTrigger>
      <PopoverSurface>
        <div className={styles.grantForm}>
          <GrantFields value={grant} policies={policies} events={events} disabled={busy} onChange={setGrant} />
          <Button
            appearance="primary"
            disabled={busy || !grantReady(grant)}
            onClick={() => void onAdd(grant).then((added) => added && setOpen(false))}
          >
            Give access
          </Button>
        </div>
      </PopoverSurface>
    </Popover>
  )
}
