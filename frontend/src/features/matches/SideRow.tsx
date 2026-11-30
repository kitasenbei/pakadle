import {
  Avatar,
  Badge,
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
  Spinner,
  Tooltip,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components'
import { FlagRegular, TrophyRegular } from '@fluentui/react-icons'
import { type KeyboardEvent, type ReactNode, useRef, useState } from 'react'
import { useSwapSide } from '../stages/useSwapSide'
import { useEventCan } from '../auth/session'
import { settings } from '../../settings'
import type { Match, MatchPatchInput, MatchSlot } from '@pakadle/shared'
import { ordinal, vocabulary } from '../../vocabulary'

const useStyles = makeStyles({
  rowDraggable: {
    cursor: 'grab',
  },
  // While dragging: sides that can't take the player fade, the one under it is outlined.
  rowUnavailable: {
    opacity: 0.45,
  },
  rowPending: {
    opacity: 0.6,
  },
  pendingSpinner: {
    width: '24px',
    flexShrink: 0,
  },
  rowLifted: {
    opacity: 0.4,
  },
  rowTarget: {
    boxShadow: `inset 0 0 0 ${tokens.strokeWidthThick} ${tokens.colorBrandStroke1}`,
  },
  rowNoOpponent: {
    backgroundColor: tokens.colorNeutralStroke1Pressed,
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
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStrokeAlpha}`,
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
    backgroundColor: tokens.colorBrandBackground2Pressed,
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
  nameNoOpponent: {
    color: tokens.colorNeutralForeground2,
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
  // Editable scores keep a visible field, so an empty one still reads as somewhere to type.
  scoreEditable: {
    backgroundColor: tokens.colorNeutralBackground3,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  scoreEditableOnAccent: {
    backgroundColor: tokens.colorBrandBackground2,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorBrandStroke2}`,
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
})

const NO_PLACING = 'none'

function formatScore(score: number): string {
  return score.toLocaleString(undefined, { maximumFractionDigits: 3 })
}

interface ScoreCellProps {
  score: number | null
  label: string
  onAccent: boolean
  onCommit: (score: number | null) => void
}

function ScoreCell({ score, label, onAccent, onCommit }: ScoreCellProps) {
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
        className={mergeClasses(
          styles.scoreButton,
          styles.scoreEditable,
          onAccent && styles.scoreEditableOnAccent,
          score === null && styles.scoreEmpty,
        )}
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

export interface SideRowProps {
  match: Match
  slot: MatchSlot
  divider: boolean
  // An empty side nobody will take, in a match its one player goes through without playing.
  noOpponent: boolean
  onPatch: (match: Match, patch: MatchPatchInput) => void
}

export function SideRow({ match, slot, divider, noOpponent, onPatch }: SideRowProps) {
  const styles = useStyles()
  const name = slot.participant_name
  const isWinner = slot.placing === 1
  const manySided = match.slots.length > 2
  const seated = match.slots.filter((candidate) => candidate.participant_id !== null)
  const canScore = useEventCan()('matches.score')
  const hasActions = canScore && !match.is_completed && slot.participant_id !== null
  const { setNodeRef: dragRef, handleProps, ...swap } = useSwapSide(match, slot)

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
      {swap.pending ? (
        <Spinner size="extra-tiny" className={styles.pendingSpinner} aria-label="Moving" />
      ) : (
        name !== null && (
          <Avatar
            size={24}
            name={name}
            color={isWinner ? 'brand' : 'neutral'}
            image={slot.avatar_url ? { src: slot.avatar_url, alt: '' } : undefined}
            aria-hidden
          />
        )
      )}
      <span
        className={mergeClasses(
          styles.name,
          isWinner && styles.nameWinner,
          name === null && styles.nameUnknown,
          noOpponent && styles.nameNoOpponent,
        )}
      >
        {name ?? (noOpponent ? vocabulary.noOpponent : vocabulary.emptySide)}
      </span>
      {slot.forfeited && (
        <Badge appearance="tint" size="small" color="severe">
          {vocabulary.forfeitMark}
        </Badge>
      )}
    </>
  )

  const className = mergeClasses(styles.identity, hasActions && styles.rowClickable)
  const { onKeyDown: startByKey, ...dragHandle } = handleProps as {
    onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void
  }

  return (
    <Tooltip
      content={swap.blocked ?? ''}
      relationship="description"
      visible={swap.isOver && swap.blocked !== null}
      positioning="above"
    >
      <div
        ref={dragRef}
        aria-busy={swap.pending || undefined}
        {...dragHandle}
        // Enter and Space on the name still open its menu; the row itself picks the player up.
        onKeyDown={(event) => event.target === event.currentTarget && startByKey?.(event)}
        className={mergeClasses(
          styles.row,
          divider && styles.rowDivider,
          isWinner && styles.rowWinner,
          noOpponent && styles.rowNoOpponent,
          swap.canDrag && styles.rowDraggable,
          swap.active && !swap.isSource && swap.blocked !== null && styles.rowUnavailable,
          swap.isSource && styles.rowLifted,
          swap.pending && styles.rowPending,
          swap.isOver && swap.blocked === null && styles.rowTarget,
        )}
      >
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
              onAccent={isWinner}
              onCommit={(score) => onPatch(match, { slots: [{ slot: slot.slot, score }] })}
            />
          </span>
        )}
      </div>
    </Tooltip>
  )
}
