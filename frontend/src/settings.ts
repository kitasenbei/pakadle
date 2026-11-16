export const settings = {
  tokenStorageKey: 'pakadle-management.token',
  polling: {
    matches: 3000,
    stages: 3000,
    participants: 10000,
    events: 10000,
    event: 30000,
  },
  participantsPerPage: 10,
  narrowBreakpoint: 768,
  layout: {
    cardWidth: 288,
    headerHeight: 32,
    rowHeight: 40,
    columnGap: 64,
    columnLabelHeight: 28,
    rowGap: 20,
    padding: 24,
  },
  backdrop: {
    opacity: 0.55,
    blur: '16px',
  },
} as const
