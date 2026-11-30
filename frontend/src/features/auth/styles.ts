import { makeStyles, tokens } from '@fluentui/react-components'
import background from '../../assets/login-background.webp'

export const useAuthStyles = makeStyles({
  screen: {
    minHeight: '100vh',
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: tokens.spacingHorizontalL,
    backgroundImage: `url(${background})`,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
    backgroundRepeat: 'no-repeat',
  },
  card: {
    // Visible so a badge can sit across the top edge.
    overflow: 'visible',
    width: '100%',
    maxWidth: '400px',
    boxSizing: 'border-box',
    padding: tokens.spacingVerticalXXL,
    boxShadow: tokens.shadow28,
  },
  wide: {
    maxWidth: '560px',
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalL,
  },
  input: {
    ':autofill': {
      boxShadow: `0 0 0 100px ${tokens.colorNeutralBackground1} inset`,
      WebkitTextFillColor: tokens.colorNeutralForeground1,
      caretColor: tokens.colorNeutralForeground1,
      filter: 'none',
    },
    ':-webkit-autofill': {
      boxShadow: `0 0 0 100px ${tokens.colorNeutralBackground1} inset`,
      WebkitTextFillColor: tokens.colorNeutralForeground1,
      caretColor: tokens.colorNeutralForeground1,
    },
  },
  switch: {
    alignSelf: 'center',
  },
  playerHint: {
    alignSelf: 'center',
    color: tokens.colorNeutralForeground3,
  },
  remember: {
    alignSelf: 'flex-start',
    marginLeft: `calc(-1 * ${tokens.spacingHorizontalS})`,
  },
})
