import {
  Button,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  MessageBarTitle,
  makeStyles,
  tokens,
} from '@fluentui/react-components'
import { CopyRegular } from '@fluentui/react-icons'
import { type CreatedInvite, type IssuedSetup, inviteUrl, setupUrl } from '../api'

const useStyles = makeStyles({
  link: {
    fontFamily: tokens.fontFamilyMonospace,
    overflowWrap: 'anywhere',
    userSelect: 'all',
  },
})

// The link a new or reset account uses to choose its password. Whoever opens it first sets the
// password, so it should go straight to the person, and it works only once.
export function SetupNotice({ issued }: { issued: IssuedSetup }) {
  const styles = useStyles()
  const url = setupUrl(issued.setup.code)
  const expires = new Date(issued.setup.expires_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  return (
    <MessageBar intent="success" layout="multiline">
      <MessageBarBody>
        <MessageBarTitle>Password link for {issued.user.name}</MessageBarTitle>
        <div className={styles.link}>{url}</div>
        Send it only to {issued.user.name}. It works once, until {expires}, and can't be shown again.
      </MessageBarBody>
      <MessageBarActions>
        <Button icon={<CopyRegular />} onClick={() => void navigator.clipboard.writeText(url)}>
          Copy
        </Button>
      </MessageBarActions>
    </MessageBar>
  )
}

// The link an invite becomes: whoever opens it first picks the handle and password, so it
// should go straight to the person, and it works only once.
export function InviteNotice({ created }: { created: CreatedInvite }) {
  const styles = useStyles()
  const url = inviteUrl(created.invite.code)
  const expires = new Date(created.invite.expires_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  return (
    <MessageBar intent="success" layout="multiline">
      <MessageBarBody>
        <MessageBarTitle>Invite link</MessageBarTitle>
        <div className={styles.link}>{url}</div>
        Send it only to the person you are inviting. They pick their own handle and password. It works once, until{' '}
        {expires}, and can't be shown again.
      </MessageBarBody>
      <MessageBarActions>
        <Button icon={<CopyRegular />} onClick={() => void navigator.clipboard.writeText(url)}>
          Copy
        </Button>
      </MessageBarActions>
    </MessageBar>
  )
}
