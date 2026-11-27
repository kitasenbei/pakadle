import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  Badge,
  Button,
  Checkbox,
  Dropdown,
  Field,
  InfoLabel,
  Input,
  MessageBar,
  MessageBarBody,
  Option,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Tab,
  TabList,
  Tag,
  TagGroup,
  Tooltip,
  makeStyles,
  tokens,
} from '@fluentui/react-components'
import { AddRegular, DeleteRegular, KeyResetRegular } from '@fluentui/react-icons'
import { type FormEvent, useState } from 'react'
import { type IssuedSetup, api, errorMessage } from '../api'
import { usePolled } from '../hooks/usePolled'
import { useCan, useSession } from '../session'
import { settings } from '../settings'
import type { EventSummary, GrantInput, GrantScope, Person, Policy } from '../types'
import { vocabulary } from '../vocabulary'
import { ConfirmDialog } from './ConfirmDialog'
import { SetupNotice } from './SetupNotice'
import { TrashPanel } from './TrashPanel'

const useStyles = makeStyles({
  content: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalL,
  },
  form: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    gap: tokens.spacingHorizontalM,
  },
  grow: {
    flexGrow: 1,
    minWidth: '160px',
  },
  people: {
    display: 'flex',
    flexDirection: 'column',
  },
  person: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalS} 0`,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  personName: {
    flexShrink: 0,
    width: '140px',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  personAccess: {
    flexGrow: 1,
    minWidth: 0,
    flexWrap: 'wrap',
  },
  personActions: {
    flexShrink: 0,
    display: 'flex',
  },
  grantForm: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    width: '260px',
  },
  permissions: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    '@media (max-width: 480px)': {
      gridTemplateColumns: '1fr',
    },
  },
  policyActions: {
    display: 'flex',
    gap: tokens.spacingHorizontalS,
    paddingTop: tokens.spacingVerticalM,
  },
  policyHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
  },
})

interface GrantFieldsProps {
  value: GrantInput
  policies: Policy[]
  events: EventSummary[]
  disabled: boolean
  onChange: (value: GrantInput) => void
}

function GrantFields({ value, policies, events, disabled, onChange }: GrantFieldsProps) {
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

function grantReady(grant: GrantInput): boolean {
  return grant.policy_id > 0 && (grant.scope !== 'event' || grant.event_id !== null)
}

function defaultGrant(policies: Policy[]): GrantInput {
  const organizer =
    policies.find((policy) => policy.name === 'Organizer') ?? policies.find((policy) => !policy.is_builtin)
  return { policy_id: organizer?.id ?? 0, scope: 'own', event_id: null }
}

interface AddAccessProps {
  person: Person
  policies: Policy[]
  events: EventSummary[]
  busy: boolean
  onAdd: (grant: GrantInput) => Promise<boolean>
}

function AddAccess({ person, policies, events, busy, onAdd }: AddAccessProps) {
  const styles = useStyles()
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

interface ManagerProps {
  policies: Policy[]
  refreshPolicies: () => void
}

function PeopleManager({ policies, accounts }: ManagerProps & { accounts: boolean }) {
  const styles = useStyles()
  const { user: me, meta } = useSession()
  const can = useCan()
  const people = usePolled(api.getUsers, 'people', settings.polling.events)
  const events = usePolled(api.getEvents, 'people-events', settings.polling.events)
  const eventList = events.data?.events ?? []
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [issued, setIssued] = useState<IssuedSetup | null>(null)
  const [resetting, setResetting] = useState<Person | null>(null)
  const scopeLabel = (scope: GrantScope) => meta.scopes.find((candidate) => candidate.id === scope)?.label ?? scope

  const run = async (action: () => Promise<IssuedSetup | null>): Promise<boolean> => {
    setBusy(true)
    setError(null)
    try {
      const result = await action()
      if (result) {
        setIssued(result)
      }
      people.refresh()
      return true
    } catch (reason) {
      setError(errorMessage(reason))
      return false
    } finally {
      setBusy(false)
    }
  }
  const quietly = (action: () => Promise<unknown>) =>
    run(async () => {
      await action()
      return null
    })

  const add = (event: FormEvent) => {
    event.preventDefault()
    void run(async () => {
      const result = await api.createUser({ name: name.trim() })
      setName('')
      return result
    })
  }

  return (
    <>
      {error !== null && (
        <MessageBar intent="error">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
      {issued !== null && <SetupNotice issued={issued} />}
      <ConfirmDialog
        open={resetting !== null}
        title={`Reset ${resetting?.name ?? ''}'s password`}
        confirmLabel="Reset password"
        busy={busy}
        onConfirm={() => {
          const target = resetting
          setResetting(null)
          if (target) {
            void run(() => api.resetPassword(target.id))
          }
        }}
        onClose={() => setResetting(null)}
      >
        {resetting?.name} is signed out everywhere and their password stops working. You get a one-time link to send
        them, to choose a new one.
      </ConfirmDialog>
      {accounts && (
        <form className={styles.form} onSubmit={add}>
          <Field
            label={{ children: <InfoLabel info={vocabulary.handleHelp}>{vocabulary.handle}</InfoLabel> }}
            required
            className={styles.grow}
          >
            <Input
              value={name}
              maxLength={meta.limits.name_length}
              disabled={busy}
              onChange={(_, data) => setName(data.value)}
            />
          </Field>
          <Button type="submit" appearance="primary" icon={<AddRegular />} disabled={busy || name.trim() === ''}>
            Add {vocabulary.person.one}
          </Button>
        </form>
      )}
      <div className={styles.people}>
        {(people.data?.users ?? []).map((person) => (
          <div key={person.id} className={styles.person}>
            <span className={styles.personName}>
              {person.name}
              {person.id === me.id && ' (you)'}
            </span>
            <TagGroup
              className={styles.personAccess}
              aria-label={`Access of ${person.name}`}
              onDismiss={(_, data) => void quietly(() => api.removeGrant(person.id, Number(data.value)))}
            >
              {person.grants.map((entry) => (
                <Tag
                  key={entry.id}
                  value={String(entry.id)}
                  size="small"
                  appearance={person.is_root ? 'brand' : 'filled'}
                  dismissible={!accounts && can('people.manage') && !person.is_root}
                >
                  {[entry.policy_name, entry.scope === 'event' ? entry.event_name : scopeLabel(entry.scope)]
                    .filter(Boolean)
                    .join(' · ')}
                </Tag>
              ))}
            </TagGroup>
            {!person.is_root && (
              <span className={styles.personActions}>
                {!accounts && can('people.manage') && (
                  <AddAccess
                    person={person}
                    policies={policies}
                    events={eventList}
                    busy={busy}
                    onAdd={(input) => quietly(() => api.addGrant(person.id, input))}
                  />
                )}
                {accounts && (
                  <Tooltip content="Reset password" relationship="label">
                    <Button
                      appearance="subtle"
                      icon={<KeyResetRegular />}
                      disabled={busy}
                      onClick={() => setResetting(person)}
                    />
                  </Tooltip>
                )}
                {accounts && person.id !== me.id && (
                  <Tooltip content={`Remove ${person.name}`} relationship="label">
                    <Button
                      appearance="subtle"
                      icon={<DeleteRegular />}
                      disabled={busy}
                      onClick={() => void quietly(() => api.deleteUser(person.id))}
                    />
                  </Tooltip>
                )}
              </span>
            )}
          </div>
        ))}
      </div>
    </>
  )
}

interface PolicyEditorProps {
  policy: Policy | null
  editable: boolean
  onSaved: () => void
}

function PolicyEditor({ policy, editable, onSaved }: PolicyEditorProps) {
  const builtin = policy?.is_builtin ?? false
  const styles = useStyles()
  const { meta } = useSession()
  const [name, setName] = useState(policy?.name ?? '')
  const [permissions, setPermissions] = useState<string[]>(policy?.permissions ?? ['events.view'])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
      if (!policy) {
        setName('')
        setPermissions(['events.view'])
      }
      onSaved()
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setBusy(false)
    }
  }
  const toggle = (id: string, checked: boolean) =>
    setPermissions((current) => (checked ? [...current, id] : current.filter((permission) => permission !== id)))

  return (
    <div>
      {error !== null && (
        <MessageBar intent="error">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
      {editable && !builtin && (
        <Field label="Name" required>
          <Input
            value={name}
            maxLength={meta.limits.round_name_length}
            disabled={busy}
            onChange={(_, data) => setName(data.value)}
          />
        </Field>
      )}
      <div className={styles.permissions}>
        {meta.permissions.map((permission) => (
          <Checkbox
            key={permission.id}
            label={permission.label}
            checked={permissions.includes(permission.id)}
            disabled={busy || !editable}
            onChange={(_, data) => toggle(permission.id, data.checked === true)}
          />
        ))}
      </div>
      {editable && (
        <div className={styles.policyActions}>
          <Button
            appearance="primary"
            disabled={busy || name.trim() === ''}
            onClick={() =>
              void run(() =>
                policy
                  ? api.updatePolicy(policy.id, { name: name.trim(), permissions })
                  : api.createPolicy({ name: name.trim(), permissions }),
              )
            }
          >
            {policy ? 'Save' : 'Create'}
          </Button>
          {policy && !builtin && (
            <Button
              icon={<DeleteRegular />}
              disabled={busy}
              onClick={() => void run(() => api.deletePolicy(policy.id))}
            >
              Delete
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

function PolicyManager({ policies, refreshPolicies }: ManagerProps) {
  const styles = useStyles()
  const canEdit = useCan()('policies.manage')

  return (
    <Accordion collapsible>
      {policies.map((policy) => (
        <AccordionItem key={policy.id} value={String(policy.id)}>
          <AccordionHeader>
            <span className={styles.policyHeader}>
              {policy.name}
              {policy.is_builtin && (
                <Badge appearance="tint" size="small" color="brand">
                  Built in
                </Badge>
              )}
            </span>
          </AccordionHeader>
          <AccordionPanel>
            <PolicyEditor
              key={`${policy.id}-${policy.name}-${policy.permissions.join()}`}
              policy={policy}
              editable={canEdit && !policy.is_locked}
              onSaved={refreshPolicies}
            />
          </AccordionPanel>
        </AccordionItem>
      ))}
      {canEdit && (
        <AccordionItem value="new">
          <AccordionHeader icon={<AddRegular />}>New {vocabulary.policy.one}</AccordionHeader>
          <AccordionPanel>
            <PolicyEditor policy={null} editable onSaved={refreshPolicies} />
          </AccordionPanel>
        </AccordionItem>
      )}
    </Accordion>
  )
}

export type AccessSection = 'access' | 'accounts' | 'policies' | 'trash'

const SECTION_LABELS: Record<AccessSection, string> = {
  access: 'Access',
  accounts: 'Accounts',
  policies: vocabulary.policy.Many,
  trash: 'Trash',
}

export function AccessManager({ sections }: { sections: AccessSection[] }) {
  const styles = useStyles()
  const [selected, setSelected] = useState<AccessSection>(sections[0] ?? 'access')
  const policies = usePolled(api.getPolicies, 'policies', settings.polling.events)
  const list = policies.data?.policies ?? []

  return (
    <div className={styles.content}>
      {sections.length > 1 && (
        <TabList selectedValue={selected} onTabSelect={(_, data) => setSelected(data.value as AccessSection)}>
          {sections.map((section) => (
            <Tab key={section} value={section}>
              {SECTION_LABELS[section]}
            </Tab>
          ))}
        </TabList>
      )}
      {policies.error !== null && policies.data === null && (
        <MessageBar intent="error">
          <MessageBarBody>{policies.error}</MessageBarBody>
        </MessageBar>
      )}
      {policies.data !== null &&
        (selected === 'trash' ? (
          <TrashPanel />
        ) : selected === 'policies' ? (
          <PolicyManager policies={list} refreshPolicies={policies.refresh} />
        ) : (
          <PeopleManager
            key={selected}
            policies={list}
            refreshPolicies={policies.refresh}
            accounts={selected === 'accounts'}
          />
        ))}
    </div>
  )
}
