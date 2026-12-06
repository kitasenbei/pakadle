import {
  Body1,
  Button,
  Card,
  Divider,
  MessageBar,
  MessageBarBody,
  Spinner,
  Title3,
  makeStyles,
  tokens,
} from '@fluentui/react-components'
import { AddRegular, PeopleAddRegular } from '@fluentui/react-icons'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import { api, errorMessage } from '../../api/client'
import { keys, queries, useAction } from '../../api/queries'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import { useNotify } from '../../hooks/useNotify'
import { useEventCan, useSession } from '../auth/session'
import { settings } from '../../settings'
import type {
  GenerateInput,
  Match,
  MatchCreateInput,
  MatchPatchInput,
  Participant,
  StageSummary,
  SwapInput,
} from '@pakadle/shared'
import type { MatchDraft } from '../matches/MatchEditDialog'
import { count, vocabulary } from '../../vocabulary'
import { MatchEditDialog } from '../matches/MatchEditDialog'
import { RegistrationCard } from '../registration/RegistrationCard'
import { ShareMatchDialog } from '../matches/ShareMatchDialog'
import { DeleteStagesButton, GenerateButton } from './StageActions'
import { LateJoinersNote } from './LateJoinersNote'
import { StageTree } from './StageTree'

const useStyles = makeStyles({
  page: {
    flexGrow: 1,
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalL,
  },
  empty: {
    alignSelf: 'center',
    alignItems: 'center',
    textAlign: 'center',
    gap: tokens.spacingVerticalM,
    padding: tokens.spacingVerticalXXXL,
    maxWidth: '420px',
    width: '100%',
    boxSizing: 'border-box',
  },
  emptyNote: {
    color: tokens.colorNeutralForeground3,
  },
  emptyDivider: {
    width: '100%',
  },
  emptyActions: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: tokens.spacingHorizontalS,
  },
  // Keeps the room the icon used to take, so the title doesn't sit tight against the top.
  emptySpace: {
    display: 'block',
    height: '48px',
  },
  // Sits on the event color, so it is solid white with the accent color, like the header buttons.
  tabAction: {
    backgroundColor: tokens.colorNeutralBackground1,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    color: tokens.colorBrandForeground1,
    '& .fui-Button__icon': {
      color: tokens.colorBrandForeground1,
    },
    ':hover': {
      backgroundColor: tokens.colorBrandBackground2,
      border: `${tokens.strokeWidthThin} solid ${tokens.colorBrandStroke2}`,
      color: tokens.colorBrandForeground2Hover,
      '& .fui-Button__icon': {
        color: tokens.colorBrandForeground2Hover,
      },
    },
    ':hover:active': {
      backgroundColor: tokens.colorBrandBackground2Pressed,
      border: `${tokens.strokeWidthThin} solid ${tokens.colorBrandStroke2}`,
      color: tokens.colorBrandForeground2Pressed,
      '& .fui-Button__icon': {
        color: tokens.colorBrandForeground2Pressed,
      },
    },
  },
})

export interface StagePageProps {
  eventId: number
  eventName: string
  stage: StageSummary | null
  tabSlot: HTMLElement | null
  tabEndSlot: HTMLElement | null
  participants: Participant[]
  onNewStage: () => void
  onAddParticipants: () => void
}

export function StagePage({
  eventId,
  eventName,
  stage,
  tabSlot,
  tabEndSlot,
  participants,
  onNewStage,
  onAddParticipants,
}: StagePageProps) {
  const styles = useStyles()
  const isNarrow = useMediaQuery(`(max-width: ${settings.narrowBreakpoint}px)`)
  const { discord_registration: discordRegistration } = useSession().meta
  const notify = useNotify()
  const can = useEventCan()
  const managesStages = can('stages.manage')
  const [editing, setEditing] = useState<Match | MatchDraft | null>(null)
  const [sharing, setSharing] = useState<Match | null>(null)
  const stageId = stage?.id ?? null
  const stages = useQuery(queries.stages(eventId))
  const matches = useQuery({ ...queries.matches(stageId ?? 0), enabled: stageId !== null })
  const affected = [keys.stages(eventId), ['stages'], keys.participants(eventId), keys.events]
  const generateStages = useAction((request: GenerateInput) => api.generateStages(eventId, request), affected, {
    onError: notify.error,
  })
  const deleteStages = useAction(() => api.deleteAllStages(eventId), affected, { onError: notify.error })
  const updateMatch = useAction(
    ({ id, data }: { id: number; data: MatchPatchInput }) => api.updateMatch(id, data),
    affected,
  )
  const swapSides = useAction((data: SwapInput) => api.swapSides(data), affected)
  const addMatch = useAction(
    ({ stageId: target, data }: { stageId: number; data: MatchCreateInput }) => api.createMatch(target, data),
    affected,
  )

  const generate = async (request: GenerateInput) => {
    await generateStages.mutateAsync(request)
  }

  const deleteAll = async () => {
    await deleteStages.mutateAsync()
  }

  const saveMatch = async (matchId: number, data: MatchPatchInput) => {
    await updateMatch.mutateAsync({ id: matchId, data })
  }

  const createMatch = async (targetStageId: number, data: MatchCreateInput) => {
    await addMatch.mutateAsync({ stageId: targetStageId, data })
  }

  const patchMatch = (match: Match, patch: MatchPatchInput) =>
    updateMatch.mutate({ id: match.id, data: patch }, { onError: notify.error })

  const canAddMatch = participants.length >= 2
  const addParticipants = (
    <Button appearance="primary" icon={<PeopleAddRegular />} onClick={onAddParticipants}>
      Add {vocabulary.participant.many}
    </Button>
  )
  const needsParticipants = `Needs at least 2 ${vocabulary.participant.many}`
  // In the tab row on a phone the label would crowd out the stage tabs, so it is icon-only there.
  const addMatchButton = (target: StageSummary, appearance: 'subtle' | 'primary') => (
    <Button
      appearance={appearance}
      aria-label={appearance === 'subtle' && isNarrow ? `Add ${vocabulary.match.one}` : undefined}
      className={appearance === 'subtle' && canAddMatch ? styles.tabAction : undefined}
      size={appearance === 'subtle' ? 'small' : 'medium'}
      icon={<AddRegular />}
      disabled={!canAddMatch}
      onClick={() => setEditing({ stage_id: target.id, stage_name: target.name })}
    >
      {appearance === 'subtle' && isNarrow ? null : `Add ${vocabulary.match.one}`}
    </Button>
  )

  if (stages.isPending) {
    return <Spinner size="large" label={`Loading ${vocabulary.stage.many}...`} />
  }

  if (stages.isError) {
    return (
      <MessageBar intent="error">
        <MessageBarBody>{errorMessage(stages.error)}</MessageBarBody>
      </MessageBar>
    )
  }

  if (stages.data.stages.length === 0) {
    const registered = participants.filter((participant) => participant.is_registered).length
    return (
      <Card className={styles.empty}>
        <span className={styles.emptySpace} aria-hidden />
        <Title3>No {vocabulary.stage.many} yet</Title3>
        <Body1 className={styles.emptyNote}>
          {registered >= 2
            ? `${count(registered, vocabulary.participant)} registered`
            : `Needs at least 2 registered ${vocabulary.participant.many}`}
        </Body1>
        <div className={styles.emptyActions}>
          {registered >= 2
            ? managesStages && <GenerateButton hasStages={false} label="Generate" onGenerate={generate} />
            : can('participants.manage') && addParticipants}
          {managesStages && (
            <Button icon={<AddRegular />} onClick={onNewStage}>
              Start empty
            </Button>
          )}
        </div>
        {discordRegistration && can('participants.manage') && (
          <>
            <Divider className={styles.emptyDivider} />
            <RegistrationCard eventId={eventId} embedded />
          </>
        )}
      </Card>
    )
  }

  const hasMatches = (matches.data?.matches.length ?? 0) > 0

  return (
    <div className={styles.page}>
      {tabSlot !== null &&
        managesStages &&
        createPortal(
          <>
            <GenerateButton hasStages compact onGenerate={generate} />
            <DeleteStagesButton onDeleteAll={deleteAll} />
          </>,
          tabSlot,
        )}
      {tabEndSlot !== null &&
        stage !== null &&
        stage.format === null &&
        hasMatches &&
        managesStages &&
        createPortal(addMatchButton(stage, 'subtle'), tabEndSlot)}
      {managesStages && stages.data.stages.some((candidate) => candidate.format !== null) && (
        <LateJoinersNote eventId={eventId} participants={participants} onRebuild={generate} />
      )}
      {matches.isError && (
        <MessageBar intent="error">
          <MessageBarBody>{errorMessage(matches.error)}</MessageBarBody>
        </MessageBar>
      )}
      {matches.isLoading ? (
        <Spinner size="large" label={`Loading ${vocabulary.match.many}...`} />
      ) : matches.data && hasMatches ? (
        <StageTree
          matches={matches.data.matches}
          onEdit={setEditing}
          onPatch={patchMatch}
          onShare={setSharing}
          onSwap={
            managesStages && stage?.format != null ? (from, to) => swapSides.mutateAsync({ from, to }) : undefined
          }
        />
      ) : (
        <Card className={styles.empty}>
          <Title3>No {vocabulary.match.many} yet</Title3>
          {!canAddMatch && <Body1 className={styles.emptyNote}>{needsParticipants}</Body1>}
          {canAddMatch
            ? stage !== null && stage.format === null && managesStages && addMatchButton(stage, 'primary')
            : can('participants.manage') && addParticipants}
        </Card>
      )}
      <ShareMatchDialog
        match={sharing}
        eventName={eventName}
        showFreeTimes={can('participants.manage')}
        onSaveTime={
          can('matches.score')
            ? (match, scheduledTime) => patchMatch(match, { scheduled_time: scheduledTime })
            : undefined
        }
        onClose={() => setSharing(null)}
      />
      <MatchEditDialog
        target={editing}
        participants={participants}
        onSave={saveMatch}
        onCreate={createMatch}
        onClose={() => setEditing(null)}
      />
    </div>
  )
}
