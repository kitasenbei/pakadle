import {
  Avatar,
  Badge,
  Button,
  Caption1Strong,
  Input,
  Menu,
  MenuDivider,
  MenuGroup,
  MenuGroupHeader,
  MenuItem,
  MenuItemRadio,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components'
import {
  CheckmarkCircleRegular,
  CircleRegular,
  EditRegular,
  FlagRegular,
  ShareRegular,
  TrophyRegular,
} from '@fluentui/react-icons'
import { type ReactNode, useRef, useState } from 'react'
import { cardHeight } from '../layout'
import { useEventCan } from '../session'
import { settings } from '../settings'
import type { Match, MatchPatch, MatchSlot, MatchStatus } from '../types'
import { ordinal, vocabulary } from '../vocabulary'

const useStyles = makeStyles({
  card: {
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: tokens.colorNeutralBackground1,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke1}`,
    borderRadius: tokens.borderRadiusMedium,
    boxShadow: tokens.shadow4,
    overflow: 'hidden',
  },
  // A bye is a spot with no opponent: it is never played, so it looks like a placeholder.
  bye: {
    border: `${tokens.strokeWidthThin} dashed ${tokens.colorNeutralStroke1}`,
    boxShadow: 'none',
    backgroundImage: `repeating-linear-gradient(135deg, ${tokens.colorNeutralBackground2} 0 6px, ${tokens.colorNeutralBackground3} 6px 12px)`,
    color: tokens.colorNeutralForeground3,
  },
  byeHeader: {
    backgroundColor: 'transparent',
  },
  live: {
    border: `${tokens.strokeWidthThick} solid ${tokens.colorPaletteRedBorderActive}`,
  },
  completed: {
    border: `${tokens.strokeWidthThin} solid ${tokens.colorBrandStroke1}`,
  },
  header: {
    height: `${settings.layout.headerHeight}px`,
    boxSizing: 'border-box',
    flexShrink: 0,
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    paddingLeft: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalXS,
    backgroundColor: tokens.colorNeutralBackground3,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  statusButton: {
    flexShrink: 0,
    display: 'flex',
    padding: tokens.spacingVerticalXXS,
    border: 'none',
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: 'transparent',
    cursor: 'pointer',
    ':hover': {
      backgroundColor: tokens.colorNeutralBackground1Hover,
    },
    ':focus-visible': {
      outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}`,
    },
  },
  statusQuiet: {
    padding: tokens.spacingHorizontalXS,
    borderRadius: tokens.borderRadiusMedium,
    color: tokens.colorNeutralForeground3,
    fontSize: '16px',
  },
  roundName: {
    flexGrow: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    color: tokens.colorNeutralForeground2,
  },
  row: {
    height: `${settings.layout.rowHeight}px`,
    flexShrink: 0,
    width: '100%',
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'stretch',
    color: tokens.colorNeutralForeground1,
  },
  identity: {
    flexGrow: 1,
    minWidth: 0,
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    padding: `0 ${tokens.spacingHorizontalS}`,
    border: 'none',
    backgroundColor: 'transparent',
    color: 'inherit',
    fontFamily: 'inherit',
    fontSize: 'inherit',
    textAlign: 'left',
  },
  rowDivider: {
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke3}`,
  },
  rowClickable: {
    cursor: 'pointer',
    ':hover': {
      backgroundColor: tokens.colorNeutralBackground1Hover,
    },
    ':focus-visible': {
      outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}`,
      outlineOffset: '-2px',
    },
  },
  rowWinner: {
    backgroundColor: tokens.colorBrandBackground2,
  },
  name: {
    flexGrow: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  nameWinner: {
    fontWeight: tokens.fontWeightSemibold,
  },
  nameUnknown: {
    color: tokens.colorNeutralForeground4,
    fontStyle: 'italic',
  },
  scoreSlot: {
    flexShrink: 0,
    display: 'flex',
    alignItems: 'center',
    paddingRight: tokens.spacingHorizontalXS,
  },
  scoreButton: {
    minWidth: '40px',
    height: '28px',
    padding: `0 ${tokens.spacingHorizontalS}`,
    border: `${tokens.strokeWidthThin} solid transparent`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: 'transparent',
    color: 'inherit',
    fontFamily: 'inherit',
    fontSize: 'inherit',
    fontVariantNumeric: 'tabular-nums',
    fontWeight: tokens.fontWeightSemibold,
    textAlign: 'right',
    cursor: 'text',
    ':hover': {
      border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke1}`,
      backgroundColor: tokens.colorNeutralBackground1,
    },
    ':focus-visible': {
      outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}`,
      outlineOffset: '-2px',
    },
  },
  scoreStatic: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    boxSizing: 'border-box',
    cursor: 'default',
    ':hover': {
      border: `${tokens.strokeWidthThin} solid transparent`,
      backgroundColor: 'transparent',
    },
  },
  scoreEmpty: {
    color: tokens.colorNeutralForeground4,
    fontWeight: tokens.fontWeightRegular,
  },
  scoreInput: {
    width: '72px',
  },
  placing: {
    flexShrink: 0,
  },
  staticStatus: {
    flexShrink: 0,
    display: 'flex',
    marginRight: tokens.spacingHorizontalXS,
    color: tokens.colorNeutralForeground3,
    fontSize: '16px',
  },
})

const STATUS_COLORS: Record<MatchStatus, 'informative' | 'danger' | 'success' | 'warning' | 'severe'> = {
  scheduled: 'informative',
  in_progress: 'danger',
  completed: 'success',
  cancelled: 'warning',
  forfeit: 'severe',
}

const NO_PLACING = 'none'

function formatScore(score: number): string {
  return score.toLocaleString(undefined, { maximumFractionDigits: 3 })
}

interface ScoreCellProps {
  score: number | null
  label: string
  onCommit: (score: number | null) => void
}

function ScoreCell({ score, label, onCommit }: ScoreCellProps) {
  const styles = useStyles()
  const canScore = useEventCan()('matches.score')
  const [draft, setDraft] = useState<string | null>(null)
  const cancelled = useRef(false)

  if (!canScore) {
    return (
      <span className={mergeClasses(styles.scoreButton, styles.scoreStatic, score === null && styles.scoreEmpty)}>
        {score !== null ? formatScore(score) : '\u2013'}
      </span>
    )
  }

  if (draft === null) {
    return (
      <button
        type="button"
        className={mergeClasses(styles.scoreButton, score === null && styles.scoreEmpty)}
        aria-label={label}
        onClick={() => {
          cancelled.current = false
          setDraft(score !== null ? String(score) : '')
        }}
      >
        {score !== null ? formatScore(score) : '\u2013'}
      </button>
    )
  }

  const commit = () => {
    setDraft(null)
    if (cancelled.current) {
      return
    }
    const text = draft.trim()
    const next = text === '' ? null : Number(text)
    if (next !== null && !Number.isFinite(next)) {
      return
    }
    if (next !== score) {
      onCommit(next)
    }
  }

  return (
    <Input
      className={styles.scoreInput}
      size="small"
      type="number"
      step="any"
      value={draft}
      autoFocus
      aria-label={label}
      onChange={(_, data) => setDraft(data.value)}
      onFocus={(event) => event.target.select()}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.currentTarget.blur()
        } else if (event.key === 'Escape') {
          cancelled.current = true
          event.currentTarget.blur()
        }
      }}
    />
  )
}

interface SideRowProps {
  match: Match
  slot: MatchSlot
  divider: boolean
  // What an empty side says: TBD while a player may still arrive, Bye when nobody will.
  emptyLabel: string
  onPatch: (match: Match, patch: MatchPatch) => void
}

function SideRow({ match, slot, divider, emptyLabel, onPatch }: SideRowProps) {
  const styles = useStyles()
  const name = slot.participant_name
  const isWinner = slot.placing === 1
  const manySided = match.slots.length > 2
  const seated = match.slots.filter((candidate) => candidate.participant_id !== null)
  const canScore = useEventCan()('matches.score')
  const hasActions = canScore && !match.is_completed && slot.participant_id !== null

  const markWinner = () =>
    onPatch(match, {
      match_status: 'completed',
      slots: match.slots.map((candidate) => ({
        slot: candidate.slot,
        placing: candidate.slot === slot.slot ? 1 : null,
      })),
    })

  const forfeit = () =>
    onPatch(match, {
      match_status: 'forfeit',
      slots: seated.map((candidate) =>
        candidate.slot === slot.slot
          ? { slot: candidate.slot, placing: 2, forfeited: true }
          : { slot: candidate.slot, placing: 1, forfeited: false },
      ),
    })

  const content: ReactNode = (
    <>
      {manySided && slot.placing !== null && (
        <Badge className={styles.placing} appearance="tint" size="small" color={isWinner ? 'brand' : 'informative'}>
          {ordinal(slot.placing)}
        </Badge>
      )}
      {name !== null && (
        <Avatar
          size={24}
          name={name}
          image={slot.avatar_url ? { src: slot.avatar_url, alt: '' } : undefined}
          aria-hidden
        />
      )}
      <span className={mergeClasses(styles.name, isWinner && styles.nameWinner, name === null && styles.nameUnknown)}>
        {name ?? emptyLabel}
      </span>
      {slot.forfeited && (
        <Badge appearance="tint" size="small" color="severe">
          {vocabulary.forfeitMark}
        </Badge>
      )}
    </>
  )

  const className = mergeClasses(styles.identity, hasActions && styles.rowClickable)

  return (
    <div className={mergeClasses(styles.row, divider && styles.rowDivider, isWinner && styles.rowWinner)}>
      {hasActions ? (
        <Menu
          positioning="after"
          checkedValues={{ placing: [slot.placing === null ? NO_PLACING : String(slot.placing)] }}
          onCheckedValueChange={(_, data) => {
            const chosen = data.checkedItems[0]
            if (chosen !== undefined) {
              onPatch(match, { slots: [{ slot: slot.slot, placing: chosen === NO_PLACING ? null : Number(chosen) }] })
            }
          }}
        >
          <MenuTrigger disableButtonEnhancement>
            <button type="button" className={className}>
              {content}
            </button>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              <MenuGroup>
                <MenuGroupHeader>{name}</MenuGroupHeader>
                <MenuItem icon={<TrophyRegular />} onClick={markWinner}>
                  Mark as winner
                </MenuItem>
                <MenuItem icon={<FlagRegular />} disabled={seated.length !== 2} onClick={forfeit}>
                  Forfeit
                </MenuItem>
              </MenuGroup>
              {manySided && (
                <>
                  <MenuDivider />
                  <MenuGroup>
                    <MenuGroupHeader>Placing</MenuGroupHeader>
                    <MenuItemRadio name="placing" value={NO_PLACING}>
                      Not placed
                    </MenuItemRadio>
                    {seated.map((_, index) => (
                      <MenuItemRadio key={index} name="placing" value={String(index + 1)}>
                        {ordinal(index + 1)}
                      </MenuItemRadio>
                    ))}
                  </MenuGroup>
                </>
              )}
            </MenuList>
          </MenuPopover>
        </Menu>
      ) : (
        <div className={className}>{content}</div>
      )}
      {slot.participant_id !== null && (
        <span className={styles.scoreSlot}>
          <ScoreCell
            score={slot.score}
            label={`Score for ${name ?? vocabulary.participant.one}`}
            onCommit={(score) => onPatch(match, { slots: [{ slot: slot.slot, score }] })}
          />
        </span>
      )}
    </div>
  )
}

// In a bye only one player ever takes part. Until they arrive the first empty side waits for
// them (TBD); every other empty side is the bye.
function emptyLabel(match: Match, slot: MatchSlot): string {
  if (!match.is_bye) return vocabulary.emptySide
  const seated = match.slots.some((candidate) => candidate.participant_id !== null)
  const firstEmpty = match.slots.find((candidate) => candidate.participant_id === null)
  return !seated && firstEmpty?.slot === slot.slot ? vocabulary.emptySide : vocabulary.bye
}

export interface MatchCardProps {
  match: Match
  showRound: boolean
  onEdit: (match: Match) => void
  onPatch: (match: Match, patch: MatchPatch) => void
  onShare: (match: Match) => void
}

export function MatchCard({ match, showRound, onEdit, onPatch, onShare }: MatchCardProps) {
  const styles = useStyles()
  const canScore = useEventCan()('matches.score')
  const statusLabel = match.is_bye ? vocabulary.bye : vocabulary.statuses[match.match_status]
  const expected = match.match_status === 'scheduled' || match.match_status === 'completed'
  const scheduled = match.scheduled_time
    ? new Date(match.scheduled_time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : ''
  const badge = (
    <Badge appearance="tint" size="small" color={match.is_bye ? 'subtle' : STATUS_COLORS[match.match_status]}>
      {statusLabel}
    </Badge>
  )

  return (
    <div
      className={mergeClasses(
        styles.card,
        match.is_completed && styles.completed,
        match.match_status === 'in_progress' && styles.live,
        match.is_bye && styles.bye,
      )}
      style={{ height: cardHeight(match) }}
    >
      <div className={mergeClasses(styles.header, match.is_bye && styles.byeHeader)}>
        <Caption1Strong className={styles.roundName}>
          {showRound ? (match.round_name ?? `${vocabulary.match.One} ${match.id}`) : scheduled}
        </Caption1Strong>
        {match.is_bye || !canScore ? (
          <span className={styles.staticStatus}>
            {match.is_bye || !expected ? badge : match.is_completed ? <CheckmarkCircleRegular /> : <CircleRegular />}
          </span>
        ) : (
          <Menu
            checkedValues={{ status: [match.match_status] }}
            onCheckedValueChange={(_, data) => {
              const next = data.checkedItems[0] as MatchStatus | undefined
              if (next !== undefined && next !== match.match_status) {
                onPatch(match, { match_status: next })
              }
            }}
          >
            <MenuTrigger disableButtonEnhancement>
              <button
                type="button"
                className={mergeClasses(styles.statusButton, expected && styles.statusQuiet)}
                aria-label={`Status: ${statusLabel}`}
              >
                {expected ? match.is_completed ? <CheckmarkCircleRegular /> : <CircleRegular /> : badge}
              </button>
            </MenuTrigger>
            <MenuPopover>
              <MenuList>
                {(Object.keys(vocabulary.statuses) as MatchStatus[]).map((status) => (
                  <MenuItemRadio key={status} name="status" value={status}>
                    {vocabulary.statuses[status]}
                  </MenuItemRadio>
                ))}
              </MenuList>
            </MenuPopover>
          </Menu>
        )}
        {/* Sharing is scheduling: only for those who run the match, not players or viewers. */}
        {canScore && !match.is_bye && (
          <Button
            appearance="subtle"
            size="small"
            icon={<ShareRegular />}
            aria-label={`Share ${vocabulary.match.one}`}
            onClick={() => onShare(match)}
          />
        )}
        {canScore && (
          <Button
            appearance="subtle"
            size="small"
            icon={<EditRegular />}
            aria-label={`Edit ${vocabulary.match.one}`}
            onClick={() => onEdit(match)}
          />
        )}
      </div>
      {match.slots.map((slot, index) => (
        <SideRow
          key={slot.slot}
          match={match}
          slot={slot}
          divider={index < match.slots.length - 1}
          emptyLabel={emptyLabel(match, slot)}
          onPatch={onPatch}
        />
      ))}
    </div>
  )
}
