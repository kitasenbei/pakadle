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
import { api } from '../api'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useNotify } from '../hooks/useNotify'
import { type Polled, usePolled } from '../hooks/usePolled'
import { useEventCan, useSession } from '../session'
import { settings } from '../settings'
import type { GenerateRequest, Match, MatchCreate, MatchDraft, MatchPatch, Participant, Stage } from '../types'
import { count, vocabulary } from '../vocabulary'
import { MatchEditDialog } from './MatchEditDialog'
import { RegistrationCard } from './RegistrationCard'
import { ShareMatchDialog } from './ShareMatchDialog'
import { DeleteStagesButton, GenerateButton } from './StageActions'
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
  stages: Polled<{ stages: Stage[] }>
  stage: Stage | null
  tabSlot: HTMLElement | null
  tabEndSlot: HTMLElement | null
  participants: Participant[]
  onNewStage: () => void
  onAddParticipants: () => void
}

export function StagePage({
  eventId,
  eventName,
  stages,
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
  const matches = usePolled(
    stageId === null ? null : () => api.getStageMatches(stageId),
    `matches-${stageId ?? 'none'}`,
    settings.polling.matches,
  )

  const refreshAll = () => {
    stages.refresh()
    matches.refresh()
  }

  const generate = async (request: GenerateRequest) => {
    try {
      await api.generateStages(eventId, request)
      refreshAll()
    } catch (reason) {
      notify.error(reason)
      throw reason
    }
  }

  const deleteAll = async () => {
    try {
      await api.deleteAllStages(eventId)
      refreshAll()
    } catch (reason) {
      notify.error(reason)
      throw reason
    }
  }

  const saveMatch = async (matchId: number, data: MatchPatch) => {
    await api.updateMatch(matchId, data)
    refreshAll()
  }

  const createMatch = async (targetStageId: number, data: MatchCreate) => {
    await api.createMatch(targetStageId, data)
    refreshAll()
  }

  const patchMatch = (match: Match, patch: MatchPatch) => {
    api.updateMatch(match.id, patch).catch(notify.error).finally(refreshAll)
  }

  const canAddMatch = participants.length >= 2
  const addParticipants = (
    <Button appearance="primary" icon={<PeopleAddRegular />} onClick={onAddParticipants}>
      Add {vocabulary.participant.many}
    </Button>
  )
  const needsParticipants = `Needs at least 2 ${vocabulary.participant.many}`
  // In the tab row on a phone the label would crowd out the stage tabs, so it is icon-only there.
  const addMatch = (target: Stage, appearance: 'subtle' | 'primary') => (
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

  if (stages.loading) {
    return <Spinner size="large" label={`Loading ${vocabulary.stage.many}...`} />
  }

  if (stages.error !== null && stages.data === null) {
    return (
      <MessageBar intent="error">
        <MessageBarBody>{stages.error}</MessageBarBody>
      </MessageBar>
    )
  }

  if ((stages.data?.stages.length ?? 0) === 0) {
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
        createPortal(addMatch(stage, 'subtle'), tabEndSlot)}
      {matches.error !== null && (
        <MessageBar intent="error">
          <MessageBarBody>{matches.error}</MessageBarBody>
        </MessageBar>
      )}
      {matches.loading ? (
        <Spinner size="large" label={`Loading ${vocabulary.match.many}...`} />
      ) : matches.data && hasMatches ? (
        <StageTree matches={matches.data.matches} onEdit={setEditing} onPatch={patchMatch} onShare={setSharing} />
      ) : (
        <Card className={styles.empty}>
          <Title3>No {vocabulary.match.many} yet</Title3>
          {!canAddMatch && <Body1 className={styles.emptyNote}>{needsParticipants}</Body1>}
          {canAddMatch
            ? stage !== null && stage.format === null && managesStages && addMatch(stage, 'primary')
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
