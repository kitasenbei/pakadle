import { Body1, makeStyles, mergeClasses, tokens } from '@fluentui/react-components'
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
  withAction: {
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  text: {
    flex: '1 1 240px',
  },
  icon: {
    flexShrink: 0,
    fontSize: '18px',
    marginTop: '1px',
    color: tokens.colorNeutralForeground3,
  },
})

// A soft, tinted box for text that explains something: time zones, what is kept, what to do next.
export function Note({ icon, action, children }: { icon?: ReactNode; action?: ReactNode; children: ReactNode }) {
  const styles = useStyles()
  return (
    <div className={mergeClasses(styles.note, action !== undefined && styles.withAction)}>
      <span className={styles.icon}>{icon ?? <InfoRegular />}</span>
      <Body1 className={styles.text}>{children}</Body1>
      {action}
    </div>
  )
}
