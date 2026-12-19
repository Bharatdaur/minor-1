import type { ReactNode } from 'react'

type InputProps = { id: string; 'aria-invalid': boolean; 'aria-describedby': string; className: string }

/** A label, an input, and its help and error text, connected for screen readers. */
export function Field({ id, label, hint, error, className = '', children }: {
  id: string
  label: ReactNode
  hint?: ReactNode
  error?: string
  className?: string
  children: (input: InputProps) => ReactNode
}) {
  return (
    <div className={className}>
      <label htmlFor={id} className="block font-semibold">{label}</label>
      {children({ id, 'aria-invalid': !!error, 'aria-describedby': `${id}-note`, className: 'field mt-1.5 block' })}
      <p id={`${id}-note`} className="mt-1">
        {error && <span className="block text-danger">{error}</span>}
        {hint && <span className="block text-ink-soft">{hint}</span>}
      </p>
    </div>
  )
}
