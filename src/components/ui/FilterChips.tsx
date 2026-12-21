type FilterChipsProps<T> = {
  name: string
  legend: string
  options: readonly { value: T; label: string }[]
  selected: T
  onSelect: (value: T) => void
}

/** One filter as a row of chips: radio buttons, exactly one chosen. */
export function FilterChips<T extends string | number | undefined>({ name, legend, options, selected, onSelect }: FilterChipsProps<T>) {
  return (
    <fieldset className="flex flex-wrap gap-2">
      <legend className="sr-only">{legend}</legend>
      {options.map(({ value, label }) => (
        <label
          key={label}
          className="flex min-h-11 cursor-pointer items-center rounded-full border border-line bg-surface px-3 text-sm has-checked:border-accent has-checked:bg-accent-soft has-checked:text-accent-strong has-focus-visible:outline-2 has-focus-visible:outline-accent sm:min-h-8"
        >
          <input type="radio" name={name} checked={selected === value} onChange={() => onSelect(value)} className="sr-only" />
          {label}
        </label>
      ))}
    </fieldset>
  )
}
