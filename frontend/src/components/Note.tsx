import { Body1, makeStyles, tokens } from '@fluentui/react-components'
import { InfoRegular } from '@fluentui/react-icons'
import type { ReactNode } from 'react'

const useStyles = makeStyles({
  note: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground3,
    color: tokens.colorNeutralForeground2,
  },
  icon: {
    flexShrink: 0,
    fontSize: '18px',
    marginTop: '1px',
    color: tokens.colorNeutralForeground3,
  },
})

// A soft, tinted box for text that explains something: time zones, what is kept, what to do next.
export function Note({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  const styles = useStyles()
  return (
    <div className={styles.note}>
      <span className={styles.icon}>{icon ?? <InfoRegular />}</span>
      <Body1>{children}</Body1>
    </div>
  )
}
