// App settings (userData/settings.json). The book's own choices stay in book.json.
export const themes = ['light', 'dark', 'sepia', 'blush'] as const
export type Theme = (typeof themes)[number]
// The language of the app's own labels; a book's language is separate.
export const uiLangs = ['en', 'ur'] as const
export type UiLang = (typeof uiLangs)[number]
// The tabs of the panel beside the manuscript.
export const inspectorTabs = [
  'notes',
  'outline',
  'statistics',
  'search',
  'snapshots',
  'references'
] as const
export type InspectorTab = (typeof inspectorTabs)[number]

export interface Settings {
  theme: Theme
  uiLang: UiLang
  // Editor text size in CSS pixels.
  fontSize: number
  lineHeight: number
  // The inspector beside the manuscript: shown, which tab, and its width in CSS pixels.
  inspector: boolean
  inspectorTab: InspectorTab
  inspectorWidth: number
  // Keeps the line being written at the same height on screen.
  typewriter: boolean
  // Words to add while a book is open; 0 is no goal.
  sessionGoal: number
  // Book folders, most recent first.
  recent: string[]
}

// Nastaliq's tall stacks overlap the next line below about 1.6.
export const limits = {
  fontSize: { min: 14, max: 40, step: 1 },
  lineHeight: { min: 1.6, max: 3, step: 0.1 },
  inspectorWidth: { min: 260, max: 440, step: 1 },
  sessionGoal: { min: 0, max: 100_000, step: 50 }
} as const

export const RECENT_MAX = 5

export const defaults: Settings = {
  theme: 'light',
  uiLang: 'en',
  fontSize: 20,
  lineHeight: 2.2,
  inspector: false,
  inspectorTab: 'notes',
  inspectorWidth: 300,
  typewriter: false,
  sessionGoal: 0,
  recent: []
}

const within = (value: unknown, key: keyof typeof limits): number =>
  typeof value === 'number' && value >= limits[key].min && value <= limits[key].max
    ? value
    : defaults[key]

// Any input gives valid settings: each bad or missing value falls back to its default.
export function validSettings(raw: unknown): Settings {
  const value = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const recent = Array.isArray(value.recent) ? value.recent : []
  return {
    theme: themes.find((theme) => theme === value.theme) ?? defaults.theme,
    uiLang: uiLangs.find((lang) => lang === value.uiLang) ?? defaults.uiLang,
    fontSize: within(value.fontSize, 'fontSize'),
    lineHeight: within(value.lineHeight, 'lineHeight'),
    inspector: value.inspector === true,
    inspectorTab: inspectorTabs.find((tab) => tab === value.inspectorTab) ?? defaults.inspectorTab,
    inspectorWidth: Math.round(within(value.inspectorWidth, 'inspectorWidth')),
    typewriter: value.typewriter === true,
    sessionGoal: Math.round(within(value.sessionGoal, 'sessionGoal')),
    recent: [
      ...new Set(recent.filter((path): path is string => typeof path === 'string' && path !== ''))
    ].slice(0, RECENT_MAX)
  }
}
