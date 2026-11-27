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
    // White wash laid over the uploaded image inside the workspace, so match cards stay readable.
    veil: 'rgba(255, 255, 255, 0.45)',
    blur: '16px',
  },
  // The colors an event can pick, by the name the server stores: the color around the workspace
  // and the accent for its buttons. All keep white text at a contrast of at least 5:1.
  eventColors: {
    red: { hex: '#c62828', label: 'Red' },
    orange: { hex: '#c2410c', label: 'Orange' },
    green: { hex: '#2e7d32', label: 'Green' },
    teal: { hex: '#00796b', label: 'Teal' },
    blue: { hex: '#1565c0', label: 'Blue' },
    indigo: { hex: '#3949ab', label: 'Indigo' },
    purple: { hex: '#7b1fa2', label: 'Purple' },
    pink: { hex: '#ad1457', label: 'Pink' },
  } as Record<string, { hex: string; label: string } | undefined>,
} as const
