import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  Badge,
  Button,
  Caption1,
  Checkbox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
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
  Subtitle2,
  Tab,
  TabList,
  Tag,
  TagGroup,
  Tooltip,
  makeStyles,
  tokens,
} from '@fluentui/react-components'
import { AddRegular, DeleteRegular, EditRegular, KeyResetRegular } from '@fluentui/react-icons'
import { type FormEvent, useState } from 'react'
import { type CreatedInvite, type Invite, type IssuedSetup, api, errorMessage } from '../api'
import { usePagedSearch } from '../hooks/usePagedSearch'
import { usePolled } from '../hooks/usePolled'
import { useCan, useSession } from '../session'
import { settings } from '../settings'
import type { EventSummary, GrantInput, GrantScope, Person, Policy } from '../types'
import { vocabulary } from '../vocabulary'
import { ConfirmDialog } from './ConfirmDialog'
import { ListPager, ListSearch } from './ListControls'
import { InviteNotice, SetupNotice } from './SetupNotice'
import { TrashPanel } from './TrashPanel'

// Rows per page in the people, invite and other long lists.
const LIST_PAGE_SIZE = 10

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
  invites: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalM,
  },
  inviteWhat: {
    flexGrow: 1,
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
  },
  muted: {
    color: tokens.colorNeutralForeground3,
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

function RenameDialog({
  person,
  onClose,
  onRenamed,
}: {
  person: Person | null
  onClose: () => void
  onRenamed: () => void
}) {
  const styles = useStyles()
  const { meta } = useSession()
  const [name, setName] = useState('')
  const [shown, setShown] = useState<Person | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (person !== null && person !== shown) {
    setShown(person)
    setName(person.name)
    setError(null)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!person) return
    setBusy(true)
    setError(null)
    try {
      await api.renameUser(person.id, name.trim())
      onRenamed()
      onClose()
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={person !== null} onOpenChange={(_, data) => !data.open && !busy && onClose()}>
      <DialogSurface>
        <form onSubmit={submit}>
          <DialogBody>
            <DialogTitle>Change {shown?.name}'s handle</DialogTitle>
            <DialogContent>
              <div className={styles.grantForm}>
                {error !== null && (
                  <MessageBar intent="error">
                    <MessageBarBody>{error}</MessageBarBody>
                  </MessageBar>
                )}
                <Field label={{ children: <InfoLabel info={vocabulary.handleHelp}>{vocabulary.handle}</InfoLabel> }}>
                  <Input
                    value={name}
                    maxLength={meta.limits.name_length}
                    disabled={busy}
                    autoFocus
                    onChange={(_, data) => setName(data.value)}
                  />
                </Field>
              </div>
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" disabled={busy} onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="submit"
                appearance="primary"
                disabled={busy || name.trim() === '' || name.trim() === shown?.name}
              >
                Save
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  )
}

// Invites: links that become accounts when used. The person picks their own handle and password.
// organizersOnly: an ambassador's invites, which always make an organizer of their own events.
export function Invites({
  policies,
  events,
  organizersOnly = false,
}: {
  policies: Policy[]
  events: EventSummary[]
  organizersOnly?: boolean
}) {
  const styles = useStyles()
  const { meta } = useSession()
  const invites = usePolled(api.getInvites, 'invites', settings.polling.events)
  const [grant, setGrant] = useState<GrantInput>(() => defaultGrant(policies))
  const [created, setCreated] = useState<CreatedInvite | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const scopeLabel = (scope: GrantScope) => meta.scopes.find((candidate) => candidate.id === scope)?.label ?? scope
  const inviteList = usePagedSearch(invites.data?.invites ?? [], () => '', LIST_PAGE_SIZE)

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
      invites.refresh()
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setBusy(false)
    }
  }

  const access = (invite: Invite) =>
    invite.policy_name === null || invite.scope === null
      ? 'No access'
      : [invite.policy_name, invite.scope === 'event' ? invite.event_name : scopeLabel(invite.scope)]
          .filter(Boolean)
          .join(' · ')

  return (
    <div className={styles.invites}>
      <Subtitle2>Invites</Subtitle2>
      <Caption1 className={styles.muted}>
        {organizersOnly
          ? "Send someone a link to join as an organizer. They'll pick their own handle and password, and can run their own events."
          : "Send someone a link to join. They'll pick their own handle and password, and start with the access you choose below."}
      </Caption1>
      {error !== null && (
        <MessageBar intent="error">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
      {created !== null && <InviteNotice created={created} />}
      <div className={styles.form}>
        {!organizersOnly && (
          <GrantFields value={grant} policies={policies} events={events} disabled={busy} onChange={setGrant} />
        )}
        <Button
          appearance="primary"
          icon={<AddRegular />}
          disabled={busy || (!organizersOnly && !grantReady(grant))}
          onClick={() =>
            void run(async () => {
              setCreated(await api.createInvite(organizersOnly ? undefined : grant))
            })
          }
        >
          Create invite
        </Button>
      </div>
      {inviteList.visible.map((invite) => (
        <div key={invite.id} className={styles.person}>
          <span className={styles.inviteWhat}>
            <span>{access(invite)}</span>
            <Caption1 className={styles.muted}>
              {invite.created_by_name ? `Invited by ${invite.created_by_name} · ` : ''}expires{' '}
              {new Date(invite.expires_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
            </Caption1>
          </span>
          <Tooltip content="Revoke invite" relationship="label">
            <Button
              appearance="subtle"
              icon={<DeleteRegular />}
              disabled={busy}
              onClick={() => void run(() => api.revokeInvite(invite.id).then(() => undefined))}
            />
          </Tooltip>
        </div>
      ))}
      <ListPager
        first={inviteList.first}
        shown={inviteList.visible.length}
        total={inviteList.total}
        page={inviteList.page}
        pageCount={inviteList.pageCount}
        onPage={inviteList.setPage}
      />
    </div>
  )
}

interface ManagerProps {
  policies: Policy[]
  refreshPolicies: () => void
}

function PeopleManager({ policies, accounts }: ManagerProps & { accounts: boolean }) {
  const styles = useStyles()
  const { user: me, meta, refresh } = useSession()
  const can = useCan()
  const people = usePolled(api.getUsers, 'people', settings.polling.events)
  const events = usePolled(api.getEvents, 'people-events', settings.polling.events)
  const eventList = events.data?.events ?? []
  const [renaming, setRenaming] = useState<Person | null>(null)
  // Removing access always asks first: one tap on a chip should never take someone's role away.
  const [revoking, setRevoking] = useState<{ person: Person; grantId: number; label: string } | null>(null)
  const grantLabel = (entry: Person['grants'][number]) =>
    [entry.policy_name, entry.scope === 'event' ? entry.event_name : scopeLabel(entry.scope)]
      .filter(Boolean)
      .join(' · ')
  const peopleList = usePagedSearch(people.data?.users ?? [], (person) => person.name, LIST_PAGE_SIZE)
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
        <strong>{resetting?.name}</strong> will be signed out everywhere and their current password will stop working.
        You'll get a one-time link to send them so they can choose a new one.
      </ConfirmDialog>
      {accounts && <Invites policies={policies} events={eventList} />}
      <ConfirmDialog
        open={revoking !== null}
        title="Remove this access?"
        confirmLabel="Remove access"
        busy={busy}
        onConfirm={() => {
          const target = revoking
          setRevoking(null)
          if (target) void quietly(() => api.removeGrant(target.person.id, target.grantId))
        }}
        onClose={() => setRevoking(null)}
      >
        <span>
          <strong>{revoking?.person.name}</strong> will lose <strong>{revoking?.label}</strong> right away. Their
          account and events stay as they are, and you can give the access back later.
        </span>
      </ConfirmDialog>
      <RenameDialog
        person={renaming}
        onClose={() => setRenaming(null)}
        onRenamed={() => {
          people.refresh()
          if (renaming?.id === me.id) refresh()
        }}
      />
      <ListSearch value={peopleList.search} placeholder="Search by handle" onChange={peopleList.setSearch} />
      <div className={styles.people}>
        {peopleList.visible.map((person) => (
          <div key={person.id} className={styles.person}>
            <span className={styles.personName}>
              {person.name}
              {person.id === me.id && ' (you)'}
            </span>
            <TagGroup
              className={styles.personAccess}
              aria-label={`Access of ${person.name}`}
              onDismiss={(_, data) => {
                const entry = person.grants.find((grant) => String(grant.id) === data.value)
                if (entry) setRevoking({ person, grantId: entry.id, label: grantLabel(entry) })
              }}
            >
              {person.grants.map((entry) => (
                <Tag
                  key={entry.id}
                  value={String(entry.id)}
                  size="small"
                  appearance={person.is_root ? 'brand' : 'filled'}
                  dismissible={!accounts && can('people.manage') && !person.is_root}
                >
                  {grantLabel(entry)}
                </Tag>
              ))}
            </TagGroup>
            {accounts && (!person.is_root || me.is_root) && (
              <Tooltip content="Change handle" relationship="label">
                <Button
                  appearance="subtle"
                  icon={<EditRegular />}
                  disabled={busy}
                  onClick={() => setRenaming(person)}
                />
              </Tooltip>
            )}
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
      <ListPager
        first={peopleList.first}
        shown={peopleList.visible.length}
        total={peopleList.total}
        page={peopleList.page}
        pageCount={peopleList.pageCount}
        onPage={peopleList.setPage}
      />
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
