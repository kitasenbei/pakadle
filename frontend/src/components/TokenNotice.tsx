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

const useStyles = makeStyles({
  token: {
    fontFamily: tokens.fontFamilyMonospace,
    overflowWrap: 'anywhere',
    userSelect: 'all',
  },
})

export interface IssuedAccess {
  user: { name: string }
  token: string
}

export function TokenNotice({ issued }: { issued: IssuedAccess }) {
  const styles = useStyles()
  return (
    <MessageBar intent="success" layout="multiline">
      <MessageBarBody>
        <MessageBarTitle>Access token for {issued.user.name}</MessageBarTitle>
        <div className={styles.token}>{issued.token}</div>
        It can't be shown again. A new one can be issued any time with the key button.
      </MessageBarBody>
      <MessageBarActions>
        <Button icon={<CopyRegular />} onClick={() => void navigator.clipboard.writeText(issued.token)}>
          Copy
        </Button>
      </MessageBarActions>
    </MessageBar>
  )
}
