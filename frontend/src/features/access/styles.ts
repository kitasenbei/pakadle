import { makeStyles, tokens } from '@fluentui/react-components'

// Rows per page in the people, invite and other long lists.
export const LIST_PAGE_SIZE = 10

export const useAccessStyles = makeStyles({
  content: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalL,
  },
  form: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    gap: tokens.spacingHorizontalM,
  },
  grow: {
    flexGrow: 1,
    minWidth: '160px',
  },
  people: {
    display: 'flex',
    flexDirection: 'column',
  },
  person: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalS} 0`,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  personName: {
    flexShrink: 0,
    width: '140px',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  personAccess: {
    flexGrow: 1,
    minWidth: 0,
    flexWrap: 'wrap',
  },
  personActions: {
    flexShrink: 0,
    display: 'flex',
  },
  grantForm: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    width: '260px',
  },
  permissions: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    '@media (max-width: 480px)': {
      gridTemplateColumns: '1fr',
    },
  },
  policyActions: {
    display: 'flex',
    gap: tokens.spacingHorizontalS,
    paddingTop: tokens.spacingVerticalM,
  },
  invites: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalM,
  },
  inviteWhat: {
    flexGrow: 1,
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
  },
  muted: {
    color: tokens.colorNeutralForeground3,
  },
  policyHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
  },
})
