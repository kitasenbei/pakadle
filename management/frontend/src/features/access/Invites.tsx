import { Button, Caption1, MessageBar, MessageBarBody, Subtitle2, Tooltip } from '@fluentui/react-components'
import { AddRegular, DeleteRegular } from '@fluentui/react-icons'
import type { CreatedInvite, EventListItem, GrantInput, GrantScope, Invite, Policy } from '@pakadle/shared'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { api, errorMessage } from '../../api/client'
import { keys, queries, useAction } from '../../api/queries'
import { ListPager } from '../../components/ListControls'
import { usePagedSearch } from '../../hooks/usePagedSearch'
import { useSession } from '../auth/session'
import { GrantFields } from './GrantFields'
import { defaultGrant, grantReady } from './grants'
import { InviteNotice } from './SetupNotice'
import { LIST_PAGE_SIZE, useAccessStyles } from './styles'

// Invites: links that become accounts when used. The person picks their own handle and password.
// organizersOnly: an ambassador's invites, which always make an organizer of their own events.
export function Invites({
  policies,
  events,
  organizersOnly = false,
}: {
  policies: Policy[]
  events: EventListItem[]
  organizersOnly?: boolean
}) {
  const styles = useAccessStyles()
  const { meta } = useSession()
  const invites = useQuery(queries.invites())
  const [grant, setGrant] = useState<GrantInput>(() => defaultGrant(policies))
  const [created, setCreated] = useState<CreatedInvite | null>(null)
  const action = useAction((task: () => Promise<void>) => task(), [keys.invites])
  const busy = action.isPending
  const error = action.error ? errorMessage(action.error) : null
  const scopeLabel = (scope: GrantScope) => meta.scopes.find((candidate) => candidate.id === scope)?.label ?? scope
  const inviteList = usePagedSearch(invites.data?.invites ?? [], () => '', LIST_PAGE_SIZE)

  const run = (task: () => Promise<void>) => action.mutate(task)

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
            run(async () => {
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
              onClick={() => run(() => api.revokeInvite(invite.id).then(() => undefined))}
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
