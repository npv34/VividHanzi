/** Line icons drawn like the app's others (speaker, mic, pen): they take the text's color and size. */
const svg = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const

export function LockIcon({ className = 'inline size-[1em] align-[-0.125em]' }: { className?: string }) {
  return (
    <svg {...svg} strokeWidth={2.5} className={className}>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  )
}

/** The teacher of the lessons: a person at a board. */
export function TeacherIcon({ className = 'inline size-[1.1em] align-[-0.2em]' }: { className?: string }) {
  return (
    <svg {...svg} className={className}>
      <rect x="9" y="3" width="12" height="9" rx="1" />
      <circle cx="6" cy="10" r="2.5" />
      <path d="M2 21v-2a4 4 0 0 1 4-4h0a4 4 0 0 1 4 4v2M10 9l4-2" />
    </svg>
  )
}

/** Asking a question: a speech bubble. */
export function ChatIcon({ className = 'inline size-[1.1em] align-[-0.2em]' }: { className?: string }) {
  return (
    <svg {...svg} className={className}>
      <path d="M4 5h16v11H9l-5 4z" />
    </svg>
  )
}
