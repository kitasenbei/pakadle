import { Button, Caption1, Tooltip, makeStyles, mergeClasses, tokens } from '@fluentui/react-components'
import { ChevronLeftRegular, ChevronRightRegular } from '@fluentui/react-icons'
import { useLayoutEffect, useRef, useState } from 'react'
import { WEEKS_AHEAD, addDays, cellStart, isCellFree, isCellPast, setCell, startOfWeek } from './availability'

const useStyles = makeStyles({
  wrap: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
  },
  pager: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
  },
  range: {
    flexGrow: 1,
    textAlign: 'center',
    fontWeight: tokens.fontWeightSemibold,
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'auto repeat(7, minmax(0, 1fr))',
    gap: '2px',
    userSelect: 'none',
    touchAction: 'none',
  },
  day: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    paddingBottom: tokens.spacingVerticalXXS,
    color: tokens.colorNeutralForeground2,
    lineHeight: tokens.lineHeightBase200,
  },
  dayName: {
    fontSize: tokens.fontSizeBase200,
    fontWeight: tokens.fontWeightSemibold,
  },
  dayDate: {
    fontSize: tokens.fontSizeBase100,
    color: tokens.colorNeutralForeground3,
  },
  today: {
    color: tokens.colorBrandForeground1,
  },
  hour: {
    fontSize: tokens.fontSizeBase100,
    color: tokens.colorNeutralForeground3,
    textAlign: 'right',
    paddingRight: tokens.spacingHorizontalXS,
    lineHeight: '16px',
  },
  cell: {
    height: '16px',
    borderRadius: tokens.borderRadiusSmall,
    backgroundColor: tokens.colorNeutralBackground3,
  },
  editable: {
    cursor: 'pointer',
    ':hover': {
      outline: `${tokens.strokeWidthThin} solid ${tokens.colorBrandStroke1}`,
    },
  },
  free: {
    backgroundColor: tokens.colorBrandBackground,
  },
  past: {
    opacity: 0.35,
  },
})

function hourLabel(hour: number): string {
  return new Date(2000, 0, 1, hour).toLocaleTimeString(undefined, { hour: 'numeric' })
}

function rangeLabel(weekStart: Date): string {
  const end = addDays(weekStart, 6)
  const sameMonth = weekStart.getMonth() === end.getMonth()
  const from = weekStart.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  const to = end.toLocaleDateString(undefined, sameMonth ? { day: 'numeric' } : { month: 'short', day: 'numeric' })
  return `${from} – ${to}, ${end.getFullYear()}`
}

export interface AvailabilityGridProps {
  slots: ReadonlySet<number>
  // Without onChange the grid only shows the marks.
  onChange?: (slots: Set<number>) => void
}

// One real week at a time in the viewer's time zone, paged from this week up to WEEKS_AHEAD
// ahead. When editable, pressing a cell and dragging paints every cell passed over the same way
// as the first one; hours already past can't be marked.
export function AvailabilityGrid({ slots, onChange }: AvailabilityGridProps) {
  const styles = useStyles()
  const thisWeek = startOfWeek(new Date())
  const [offset, setOffset] = useState(0)
  const weekStart = addDays(thisWeek, offset * 7)
  const painting = useRef<boolean | null>(null)
  const latest = useRef(slots)
  useLayoutEffect(() => {
    latest.current = slots
  }, [slots])
  const today = new Date().toDateString()

  const paint = (day: number, hour: number) => {
    if (painting.current === null || !onChange || isCellPast(weekStart, day, hour)) return
    if (isCellFree(latest.current, weekStart, day, hour) !== painting.current) {
      const next = setCell(latest.current, weekStart, day, hour, painting.current)
      latest.current = next
      onChange(next)
    }
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.pager}>
        <Tooltip content="Previous week" relationship="label">
          <Button
            appearance="subtle"
            size="small"
            icon={<ChevronLeftRegular />}
            disabled={offset === 0}
            onClick={() => setOffset((current) => current - 1)}
          />
        </Tooltip>
        <Caption1 className={styles.range}>{rangeLabel(weekStart)}</Caption1>
        <Tooltip content="Next week" relationship="label">
          <Button
            appearance="subtle"
            size="small"
            icon={<ChevronRightRegular />}
            disabled={offset === WEEKS_AHEAD}
            onClick={() => setOffset((current) => current + 1)}
          />
        </Tooltip>
        <Button appearance="subtle" size="small" disabled={offset === 0} onClick={() => setOffset(0)}>
          This week
        </Button>
      </div>
      <div
        className={styles.grid}
        role="grid"
        aria-label={`Availability for ${rangeLabel(weekStart)}`}
        onPointerUp={() => (painting.current = null)}
        onPointerLeave={() => (painting.current = null)}
      >
        <span />
        {Array.from({ length: 7 }, (_, day) => {
          const date = addDays(weekStart, day)
          const isToday = date.toDateString() === today
          return (
            <span key={day} className={mergeClasses(styles.day, isToday && styles.today)}>
              <span className={styles.dayName}>{date.toLocaleDateString(undefined, { weekday: 'short' })}</span>
              <span className={mergeClasses(styles.dayDate, isToday && styles.today)}>
                {date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
              </span>
            </span>
          )
        })}
        {Array.from({ length: 24 }, (_, hour) => (
          <div key={hour} role="row" style={{ display: 'contents' }}>
            <span className={styles.hour}>{hourLabel(hour)}</span>
            {Array.from({ length: 7 }, (_, day) => {
              const free = isCellFree(slots, weekStart, day, hour)
              const past = isCellPast(weekStart, day, hour)
              const when = cellStart(weekStart, day, hour).toLocaleString(undefined, {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
              })
              return (
                <span
                  key={day}
                  role="gridcell"
                  aria-selected={free}
                  aria-disabled={past || undefined}
                  aria-label={`${when}${free ? ', free' : ''}`}
                  className={mergeClasses(
                    styles.cell,
                    onChange && !past && styles.editable,
                    free && styles.free,
                    past && styles.past,
                  )}
                  onPointerDown={(event) => {
                    if (!onChange || past) return
                    ;(event.target as HTMLElement).releasePointerCapture(event.pointerId)
                    painting.current = !free
                    paint(day, hour)
                  }}
                  onPointerEnter={() => paint(day, hour)}
                />
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
