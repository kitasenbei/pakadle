import { type BrandVariants, type Theme, createLightTheme, webLightTheme } from '@fluentui/react-components'

const fontFamilyBase =
  "'Segoe UI', 'Segoe UI Web (West European)', Selawik, -apple-system, BlinkMacSystemFont, Roboto, 'Helvetica Neue', sans-serif"

export const lightTheme: Theme = { ...webLightTheme, fontFamilyBase }

function mix(hex: string, target: number, amount: number): string {
  const channels = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16)
    return Math.round(value + (target - value) * amount)
      .toString(16)
      .padStart(2, '0')
  })
  return `#${channels.join('')}`
}

// A light theme whose brand ramp is built around one color. Fluent uses shade 80 as the
// accent itself, darker shades below it for hover and pressed, lighter ones above for tints.
export function brandTheme(hex: string): Theme {
  const shades = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160] as const
  const ramp = Object.fromEntries(
    shades.map((shade) => [
      shade,
      shade <= 80 ? mix(hex, 0, ((80 - shade) / 70) * 0.8) : mix(hex, 255, ((shade - 80) / 80) * 0.92),
    ]),
  ) as unknown as BrandVariants
  return { ...createLightTheme(ramp), fontFamilyBase }
}
