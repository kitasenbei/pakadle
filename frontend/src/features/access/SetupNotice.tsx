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
import type { CreatedInvite, IssuedSetup } from '@pakadle/shared'
import { inviteUrl, setupUrl } from '../../links'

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
        Send this only to <strong>{issued.user.name}</strong> so they can choose a password. It works once and expires
        on {expires}, and you won't be able to see it again.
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
        Send this only to the person you're inviting. It works once and expires on {expires}, and you won't be able to
        see it again.
      </MessageBarBody>
      <MessageBarActions>
        <Button icon={<CopyRegular />} onClick={() => void navigator.clipboard.writeText(url)}>
          Copy
        </Button>
      </MessageBarActions>
    </MessageBar>
  )
}
