export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'danger-quiet'

const baseClasses =
  'touch-target inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-base font-medium transition disabled:cursor-not-allowed disabled:opacity-50'

const variantClasses: Record<ButtonVariant, string> = {
  primary: 'raised bg-accent text-on-accent [--edge:var(--color-accent-edge)] hover:bg-accent-hover',
  secondary: 'raised border border-line bg-surface text-ink hover:bg-accent-soft',
  danger: 'raised bg-danger text-on-accent [--edge:var(--color-danger-edge)] hover:bg-danger/85',
  // Delete or undo as a first step: red text, no fill, so it doesn't compete with the main action
  'danger-quiet': 'bg-transparent text-danger hover:bg-danger/10',
}

/**
 * Tailwind classes for a button. They live apart from the component so that
 * <Button> and <ButtonLink> (a link that looks like a button) look the same.
 */
export function buttonClasses(variant: ButtonVariant = 'primary'): string {
  return `${baseClasses} ${variantClasses[variant]}`
}
