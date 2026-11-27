import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  Badge,
  Caption1Strong,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components'
import { useMemo } from 'react'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { CARD_WIDTH, groupByRound, layoutStage } from '../layout'
import { settings } from '../settings'
import type { Match } from '../types'
import { count, vocabulary } from '../vocabulary'
import { MatchCard, type MatchCardProps } from './MatchCard'

const useStyles = makeStyles({
  scroller: {
    flexGrow: 1,
    minHeight: 0,
    overflow: 'auto',
    backgroundColor: tokens.colorNeutralBackgroundAlpha,
    // The event's uploaded image, set on the workspace shell; absent means a plain sheet.
    backgroundImage: `linear-gradient(${settings.backdrop.veil}, ${settings.backdrop.veil}), var(--workspace-image, none)`,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
    backgroundRepeat: 'no-repeat',
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
  },
  canvas: {
    position: 'relative',
  },
  // Every other column gets a soft darker band, so each round reads as its own lane.
  lane: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.1)',
    pointerEvents: 'none',
  },
  connectors: {
    position: 'absolute',
    top: 0,
    left: 0,
    pointerEvents: 'none',
    filter: 'var(--connector-filter, none)',
  },
  connector: {
    fill: 'none',
    stroke: `var(--connector-stroke, ${tokens.colorNeutralStroke1})`,
    strokeWidth: '2px',
  },
  connectorDecided: {
    fill: 'none',
    stroke: tokens.colorBrandStroke1,
    strokeWidth: '2px',
  },
  // A white chip, so the round name stays readable over the event's image.
  columnLabel: {
    position: 'absolute',
    maxWidth: `${CARD_WIDTH}px`,
    boxSizing: 'border-box',
    padding: `${tokens.spacingVerticalXXS} ${tokens.spacingHorizontalS}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow2,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    color: tokens.colorNeutralForeground1,
  },
  slot: {
    position: 'absolute',
    width: `${CARD_WIDTH}px`,
  },
  narrowSheet: {
    padding: tokens.spacingHorizontalS,
  },
  // A white chip, like the round names on wide screens, so it reads over the event's image.
  roundHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalXXS} ${tokens.spacingHorizontalS}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow2,
  },
  roundMatches: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
  },
})

export interface StageTreeProps extends Omit<MatchCardProps, 'match' | 'showRound'> {
  matches: Match[]
}

function WideTree({ matches, ...cardProps }: StageTreeProps) {
  const styles = useStyles()
  const layout = useMemo(() => layoutStage(matches), [matches])

  return (
    <div className={styles.scroller}>
      <div className={styles.canvas} style={{ width: layout.width, height: layout.height }}>
        {layout.lanes.map((lane, index) =>
          index % 2 === 1 ? (
            <div key={lane.x} className={styles.lane} style={{ left: lane.x, width: lane.width }} aria-hidden />
          ) : null,
        )}
        <svg className={styles.connectors} width={layout.width} height={layout.height} aria-hidden>
          {layout.connectors.map((connector) => (
            <path
              key={connector.key}
              d={connector.d}
              className={connector.decided ? styles.connectorDecided : styles.connector}
            />
          ))}
        </svg>
        {layout.columnLabels.map((column) => (
          <Caption1Strong key={column.x} className={styles.columnLabel} style={{ left: column.x, top: column.y }}>
            {column.label}
          </Caption1Strong>
        ))}
        {matches.map((match) => {
          const position = layout.positions.get(match.id)
          if (!position) {
            return null
          }
          return (
            <div key={match.id} className={styles.slot} style={{ left: position.x, top: position.y }}>
              <MatchCard match={match} showRound={!layout.labelled.has(match.id)} {...cardProps} />
            </div>
          )
        })}
      </div>
    </div>
  )
}

function NarrowTree({ matches, ...cardProps }: StageTreeProps) {
  const styles = useStyles()
  const rounds = useMemo(() => groupByRound(matches), [matches])

  return (
    <div className={mergeClasses(styles.scroller, styles.narrowSheet)}>
      <Accordion multiple collapsible defaultOpenItems={rounds.map((round) => round.name)}>
        {rounds.map((round) => (
          <AccordionItem key={round.name} value={round.name}>
            <AccordionHeader>
              <span className={styles.roundHeader}>
                {round.name}
                <Badge appearance="tint" color="informative" size="small">
                  {count(round.matches.length, vocabulary.match)}
                </Badge>
              </span>
            </AccordionHeader>
            <AccordionPanel>
              <div className={styles.roundMatches}>
                {round.matches.map((match) => (
                  <MatchCard key={match.id} match={match} showRound={false} {...cardProps} />
                ))}
              </div>
            </AccordionPanel>
          </AccordionItem>
        ))}
      </Accordion>
    </div>
  )
}

export function StageTree(props: StageTreeProps) {
  const isNarrow = useMediaQuery(`(max-width: ${settings.narrowBreakpoint}px)`)
  return isNarrow ? <NarrowTree {...props} /> : <WideTree {...props} />
}
