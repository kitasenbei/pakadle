import { type Theme, webLightTheme } from '@fluentui/react-components'

const fontFamilyBase =
  "'Segoe UI', 'Segoe UI Web (West European)', Selawik, -apple-system, BlinkMacSystemFont, Roboto, 'Helvetica Neue', sans-serif"

export const lightTheme: Theme = { ...webLightTheme, fontFamilyBase }
