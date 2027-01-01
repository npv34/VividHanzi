type ProgressBarProps = {
  value: number
  max: number
  /** Text for screen readers, e.g. "Session progress". */
  label: string
}

export function ProgressBar({ value, max, label }: ProgressBarProps) {
  const percentage = max > 0 ? Math.round((value / max) * 100) : 0
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className="h-(--bar-height) overflow-hidden rounded-full bg-line"
    >
      <div className="relative h-full overflow-hidden rounded-full bg-accent transition-[width]" style={{ width: `${percentage}%` }}>
        {/* The light on its upper part */}
        <div className="absolute inset-x-1.5 top-[20%] h-1/4 rounded-full bg-white opacity-(--bar-shine)" />
      </div>
    </div>
  )
}
