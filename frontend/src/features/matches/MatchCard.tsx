import {
  Badge,
  Button,
  Caption1Strong,
  Menu,
  MenuItemRadio,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components'
import { CheckmarkCircleRegular, CircleRegular, EditRegular, ShareRegular } from '@fluentui/react-icons'
import { cardHeight } from '../stages/layout'
import { useEventCan } from '../auth/session'
import { settings } from '../../settings'
import type { Match, MatchPatchInput, MatchSlot, MatchStatus } from '@pakadle/shared'
import { vocabulary } from '../../vocabulary'

import { SideRow } from './SideRow'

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
  onPatch: (match: Match, patch: MatchPatchInput) => void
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
