import type { ReactNode } from 'react'

/**
 * One stop of the day. The section lets taps through to the island; only the panel catches them.
 * Below the lg breakpoint the island sits above the text instead of behind it.
 */
export function Stop({ id, side, dark, title, children }: {
  id: string
  side: 'left' | 'right'
  dark?: boolean
  title: string
  children: ReactNode
}) {
  return (
    <section
      id={id}
      data-stop
      aria-labelledby={`${id}-title`}
      className="pointer-events-none relative flex min-h-[95svh] scroll-mt-[46svh] items-start pt-5 pb-24 lg:min-h-[135svh] lg:scroll-mt-[-17.5svh] lg:items-center lg:py-10"
    >
      <div className={`wrap flex ${side === 'right' ? 'lg:justify-end lg:pr-14' : ''}`}>
        <div className={`pointer-events-auto w-full rounded-2xl p-5 sm:p-8 lg:w-[27rem] ${dark ? 'on-dark bg-night-deep text-white' : 'bg-paper'}`}>
          <h2 id={`${id}-title`} className="text-[clamp(1.9rem,3.2vw,2.6rem)]">{title}</h2>
          {children}
        </div>
      </div>
    </section>
  )
}
