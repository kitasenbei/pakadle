import { Button } from '@fluentui/react-components'
import { PeopleAddRegular } from '@fluentui/react-icons'
import { Fragment } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { GenerateInput, Participant } from '@pakadle/shared'
import { api } from '../../api/client'
import { keys, queries, useAction } from '../../api/queries'
import { Note } from '../../components/Note'
import { useNotify } from '../../hooks/useNotify'
import { GenerateButton } from './StageActions'

function Names({ people }: { people: Participant[] }) {
  const shown = people.length > 4 ? people.slice(0, 3) : people
  const rest = people.length - shown.length
  const parts = [...shown.map((person) => <b key={person.id}>{person.name}</b>), ...(rest > 0 ? [`${rest} more`] : [])]
  return (
    <>
      {parts.map((part, index) => (
        <Fragment key={index}>
          {index > 0 && (index === parts.length - 1 ? ' and ' : ', ')}
          {part}
        </Fragment>
      ))}
    </>
  )
}

// Shown when people registered after the bracket was made. They can take the open spots without
// touching matches already played; when there are too few, the bracket is rebuilt instead.
export function LateJoinersNote({
  eventId,
  participants,
  onRebuild,
}: {
  eventId: number
  participants: Participant[]
  onRebuild: (request: GenerateInput) => Promise<void>
}) {
  const notify = useNotify()
  const waiting = participants.filter((participant) => participant.is_registered && !participant.is_placed)
  const status = useQuery({ ...queries.lateJoiners(eventId), enabled: waiting.length > 0 })
  const place = useAction(
    () => api.placeLateJoiners(eventId),
    [keys.stages(eventId), ['stages'], keys.participants(eventId)],
    { onError: notify.error },
  )

  if (waiting.length === 0 || !status.data) {
    return null
  }
  const { open_spots: open, rebuild_allowed: canRebuild } = status.data
  const fits = open >= waiting.length
  const joined = (
    <>
      <Names people={waiting} /> {waiting.length === 1 ? 'was' : 'were'} approved after the bracket was made.
    </>
  )

  if (fits) {
    return (
      <Note
        icon={<PeopleAddRegular />}
        action={
          <Button appearance="primary" disabled={place.isPending} onClick={() => place.mutate()}>
            Add to bracket
          </Button>
        }
      >
        {joined} They can take the open spots, and matches already played stay as they are.
      </Note>
    )
  }
  return (
    <Note
      icon={<PeopleAddRegular />}
      action={canRebuild ? <GenerateButton hasStages label="Rebuild bracket" onGenerate={onRebuild} /> : undefined}
    >
      {joined} There {open === 1 ? 'is' : 'are'} only {open} open {open === 1 ? 'spot' : 'spots'} for them.{' '}
      {canRebuild
        ? 'Nothing has been played yet. Rebuilding the bracket fits everyone in.'
        : 'Some matches have already been played. Rebuilding the bracket would undo them.'}
    </Note>
  )
}
