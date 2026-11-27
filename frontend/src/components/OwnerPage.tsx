import { Button, makeStyles, tokens } from '@fluentui/react-components'
import { ArrowLeftRegular } from '@fluentui/react-icons'
import { useSession } from '../session'
import { vocabulary } from '../vocabulary'
import { AccessManager } from './AccessManager'
import { SignOutButton } from './SignOutButton'

const useStyles = makeStyles({
  page: {
    minHeight: '100vh',
    boxSizing: 'border-box',
    padding: `${tokens.spacingVerticalXL} ${tokens.spacingHorizontalL}`,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalL,
  },
  bar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  panel: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: '880px',
    boxSizing: 'border-box',
    padding: tokens.spacingHorizontalXL,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
  },
})

export interface OwnerPageProps {
  onBack: () => void
  onSignOut: () => void
}

export function OwnerPage({ onBack, onSignOut }: OwnerPageProps) {
  const styles = useStyles()
  const { user } = useSession()
  return (
    <div className={styles.page}>
      <div className={styles.bar}>
        <Button
          appearance="subtle"
          icon={<ArrowLeftRegular />}
          aria-label={`All ${vocabulary.event.many}`}
          onClick={onBack}
        />
        <SignOutButton onSignOut={onSignOut} />
      </div>
      <div className={styles.panel}>
        <AccessManager sections={user.is_root ? ['accounts', 'policies', 'trash'] : ['accounts', 'policies']} />
      </div>
    </div>
  )
}
