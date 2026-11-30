import { Button, MessageBar, MessageBarBody, Tag, TagGroup, Tooltip } from '@fluentui/react-components'
import { DeleteRegular, EditRegular, KeyResetRegular } from '@fluentui/react-icons'
import type { GrantScope, IssuedSetup, Person, Policy } from '@pakadle/shared'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { api, errorMessage } from '../../api/client'
import { keys, queries, useAction } from '../../api/queries'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { ListPager, ListSearch } from '../../components/ListControls'
import { usePagedSearch } from '../../hooks/usePagedSearch'
import { useCan, useSession } from '../auth/session'
import { AddAccess } from './GrantFields'
import { Invites } from './Invites'
import { RenameDialog } from './RenameDialog'
import { SetupNotice } from './SetupNotice'
import { LIST_PAGE_SIZE, useAccessStyles } from './styles'

export function PeopleManager({ policies, accounts }: { policies: Policy[]; accounts: boolean }) {
  const styles = useAccessStyles()
  const { user: me, meta } = useSession()
  const can = useCan()
  const people = useQuery(queries.people())
  const events = useQuery(queries.events())
  const eventList = events.data?.events ?? []
  const [renaming, setRenaming] = useState<Person | null>(null)
  // Removing access always asks first: one tap on a chip should never take someone's role away.
  const [revoking, setRevoking] = useState<{ person: Person; grantId: number; label: string } | null>(null)
  const grantLabel = (entry: Person['grants'][number]) =>
    [entry.policy_name, entry.scope === 'event' ? entry.event_name : scopeLabel(entry.scope)]
      .filter(Boolean)
      .join(' · ')
  const peopleList = usePagedSearch(people.data?.users ?? [], (person) => person.name, LIST_PAGE_SIZE)
  const [issued, setIssued] = useState<IssuedSetup | null>(null)
  const action = useAction((task: () => Promise<IssuedSetup | null>) => task(), [keys.people, keys.trash], {
    onSuccess: (result) => result && setIssued(result),
  })
  const busy = action.isPending
  const error = action.error ? errorMessage(action.error) : null
  const [resetting, setResetting] = useState<Person | null>(null)
  const scopeLabel = (scope: GrantScope) => meta.scopes.find((candidate) => candidate.id === scope)?.label ?? scope

  const run = (task: () => Promise<IssuedSetup | null>): Promise<boolean> =>
    action.mutateAsync(task).then(
      () => true,
      () => false,
    )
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
      <RenameDialog person={renaming} onClose={() => setRenaming(null)} />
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
