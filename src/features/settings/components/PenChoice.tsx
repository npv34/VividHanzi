import { t } from '../../../i18n/index.ts'
import { PEN_COLORS, PEN_COLOR_VARS, PEN_SIZES, type PenSize } from '../settings.ts'
import { useSettings } from '../settingsContext.ts'

const OPTION =
  'flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border-2 border-line bg-surface px-3 py-1.5 font-medium has-checked:border-accent has-checked:bg-accent-soft has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent'
/** How thick each pen looks in its sample, in px. */
const SAMPLE_HEIGHTS: Record<PenSize, number> = { thin: 2, medium: 7, bold: 14 }

/**
 * Size and color of the writing pen, saved in the settings. Used in Settings and in the writing
 * exercise, where it is `compact` (names only for screen readers) so the pad stays in view.
 */
export function PenChoice({ compact = false }: { compact?: boolean }) {
  const { settings, updateSettings } = useSettings()
  const legend = compact ? 'sr-only' : 'mb-2 text-ink-muted'
  return (
    <div className={`flex flex-col ${compact ? 'gap-2' : 'gap-4'}`}>
      <fieldset>
        <legend className={legend}>{t('writing.pen.size')}</legend>
        <div className="flex flex-wrap gap-2">
          {PEN_SIZES.map((size) => (
            <label key={size} className={OPTION}>
              <input type="radio" name="pen-size" checked={settings.penSize === size} onChange={() => updateSettings({ penSize: size })} className="sr-only" />
              <span aria-hidden="true" className="w-6 rounded-full" style={{ height: SAMPLE_HEIGHTS[size], background: PEN_COLOR_VARS[settings.penColor] }} />
              {t(`writing.pen.${size}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className={legend}>{t('writing.pen.color')}</legend>
        <div className="flex flex-wrap gap-2">
          {PEN_COLORS.map((color) => (
            <label key={color} className={OPTION} title={compact ? t(`writing.pen.${color}`) : undefined}>
              <input type="radio" name="pen-color" checked={settings.penColor === color} onChange={() => updateSettings({ penColor: color })} className="sr-only" />
              <span aria-hidden="true" className="size-5 rounded-full" style={{ background: PEN_COLOR_VARS[color] }} />
              <span className={compact ? 'sr-only' : undefined}>{t(`writing.pen.${color}`)}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  )
}
