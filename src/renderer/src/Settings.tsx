import { limits, type Settings as Values, type Theme, themes } from '../../shared/settings'

interface Props {
  settings: Values
  onChange: (settings: Values) => void
}

// Sliders, so a half-typed number is never an invalid setting.
function Settings({ settings, onChange }: Props): React.JSX.Element {
  const slider = (key: keyof typeof limits, label: string): React.JSX.Element => (
    <label className="flex items-center gap-2">
      {label}
      <input
        type="range"
        {...limits[key]}
        value={settings[key]}
        onChange={(e) => onChange({ ...settings, [key]: Number(e.target.value) })}
      />
      {settings[key]}
    </label>
  )
  return (
    <details className="text-sm">
      <summary className="cursor-pointer">Settings</summary>
      <div className="mt-2 flex flex-wrap items-center gap-4">
        <label>
          Theme{' '}
          <select
            className="rounded border px-2 py-1"
            value={settings.theme}
            onChange={(e) => onChange({ ...settings, theme: e.target.value as Theme })}
          >
            {themes.map((theme) => (
              <option key={theme} value={theme}>
                {theme[0].toUpperCase() + theme.slice(1)}
              </option>
            ))}
          </select>
        </label>
        {slider('fontSize', 'Text size')}
        {slider('lineHeight', 'Line height')}
      </div>
    </details>
  )
}

export default Settings
