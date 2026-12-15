/** The streak's flame, in two tones of the theme. */
export function FlameIcon({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={className}>
      <path className="fill-accent" d="M12.6 1.6c.7 3.3 2.2 4.8 3.8 6.6 1.7 1.9 3.1 4 3.1 6.7A7.4 7.4 0 0 1 12 22.4a7.4 7.4 0 0 1-7.5-7.5c0-2.800 1.300-4.900 3-6.700.3 1.500 1 2.400 2 2.900-.4-3.500.6-7 3.100-9.500Z" />
      <path className="fill-accent-soft" d="M12.300 11.500c.3 1.600 1.200 2.300 2 3.200.7.8 1.200 1.700 1.200 2.800a3.500 3.500 0 0 1-7 0c0-1.300.6-2.300 1.400-3.100.2.700.5 1.100 1 1.400-.1-1.600.3-3.100 1.400-4.300Z" />
    </svg>
  )
}
