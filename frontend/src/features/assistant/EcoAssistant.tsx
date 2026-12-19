import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Link, useMatch } from 'react-router'
import type { ChatSuggestion } from '../../lib/api/schemas'
import { TYPE_LABEL } from '../activities/queries'
import { useSession } from '../auth/session-hooks'
import { useAiChat, type ChatTurn } from './queries'

type Message = ChatTurn & {
  id: number
  mode?: 'gemini' | 'curated'
  suggestions?: ChatSuggestion[]
}

function quickPromptsFor(role: string | undefined, activitySlug: string | undefined): string[] {
  if (activitySlug) {
    return ['Explain this topic', 'Give me a hint (no spoilers)', 'What should I try next?']
  }
  if (role === 'student') {
    return ['How is my progress?', 'Explain my quiz feedback', 'Suggest my next activity']
  }
  if (role === 'teacher') {
    return ['Suggest a lesson idea', 'Help design a challenge', 'Tips for student feedback']
  }
  return ['Explain water conservation', 'How do Eco Points work?', 'Suggest a beginner activity']
}

export function EcoAssistant() {
  const { session } = useSession()
  const activityMatch = useMatch('/activities/:slug/*')
  const activitySlug = activityMatch?.params.slug
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const chat = useAiChat()
  const panelId = useId()
  const inputId = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const nextId = useRef(1)

  const prompts = quickPromptsFor(session?.accountType, activitySlug)

  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' })
  }, [messages.length, chat.isPending])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open])

  const submitPrompt = (rawText: string) => {
    const text = rawText.trim()
    if (!text || chat.isPending) return

    const history: ChatTurn[] = messages.slice(-10).map((m) => ({ role: m.role, text: m.text }))
    const userMessage: Message = { id: nextId.current++, role: 'user', text }
    setMessages((prev) => [...prev, userMessage])
    setInput('')

    chat.mutate(
      { message: text, ...(activitySlug ? { activity_slug: activitySlug } : {}), history },
      {
        onSuccess: (data) => {
          setMessages((prev) => [
            ...prev,
            {
              id: nextId.current++,
              role: 'model',
              text: data.reply,
              mode: data.mode,
              suggestions: data.suggestions,
            },
          ])
        },
      },
    )
  }

  const onFormSubmit = (event: FormEvent) => {
    event.preventDefault()
    submitPrompt(input)
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((was) => !was)}
        className="py-2 font-semibold underline-offset-8 hover:underline"
      >
        EcoGuide
      </button>

      {open && (
        <section
          id={panelId}
          role="dialog"
          aria-modal="false"
          aria-label="EcoGuide AI Assistant"
          className="fixed right-4 bottom-4 z-50 flex max-h-[min(36rem,calc(100dvh-5.5rem))] w-[min(calc(100vw-2rem),25rem)] flex-col overflow-hidden rounded-2xl border-2 border-ink bg-paper shadow-2xl"
        >
          <div className="flex items-center justify-between gap-3 bg-ink px-4 py-3 text-white">
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold">EcoGuide</h2>
              <p className="text-xs text-sky">
                {activitySlug ? 'Topic-aware assistant' : 'Environmental learning & activity helper'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => { setMessages([]); chat.reset() }}
                  className="rounded-lg px-2 py-1 text-xs font-semibold text-sky hover:bg-white/10"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                aria-label="Close EcoGuide"
                onClick={() => { setOpen(false); triggerRef.current?.focus() }}
                className="rounded-lg px-2.5 py-1 text-sm font-bold text-white hover:bg-white/15"
              >
                Close
              </button>
            </div>
          </div>

          <div aria-live="polite" className="flex-1 space-y-3 overflow-y-auto p-4">
            {messages.length === 0 ? (
              <div className="space-y-3">
                <p className="text-sm text-ink-soft">
                  Ask me about environmental concepts, your quiz feedback, Eco Points, or what activity to try next.
                </p>
                <div className="flex flex-wrap gap-2">
                  {prompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={chat.isPending}
                      onClick={() => submitPrompt(prompt)}
                      className="rounded-xl border border-ink-soft bg-white px-3 py-1.5 text-left text-sm font-semibold text-ink hover:border-ink hover:bg-sky"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div key={msg.id} className={msg.role === 'user' ? 'flex justify-end' : 'space-y-2'}>
                  <div
                    className={
                      msg.role === 'user'
                        ? 'max-w-[85%] rounded-2xl rounded-br-xs bg-leaf-deep px-3.5 py-2.5 text-sm text-white'
                        : 'rounded-2xl rounded-bl-xs border border-line bg-white px-3.5 py-2.5 text-sm text-ink'
                    }
                  >
                    <p className="whitespace-pre-line break-words">{msg.text}</p>
                    {msg.mode && (
                      <p className="mt-1.5 text-[11px] font-semibold text-ink-soft">
                        {msg.mode === 'gemini' ? 'Powered by Gemini AI' : 'EcoQuest curated guide'}
                      </p>
                    )}
                  </div>
                  {msg.suggestions && msg.suggestions.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <p className="text-xs font-semibold text-ink-soft">Suggested activities</p>
                      {msg.suggestions.map((s) => (
                        <Link
                          key={s.slug}
                          to={`/activities/${encodeURIComponent(s.slug)}`}
                          className="block rounded-xl border border-line bg-sky px-3 py-2 text-sm hover:border-ink"
                        >
                          <span className="flex items-center justify-between gap-2 font-semibold text-ink">
                            <span className="truncate">{s.title}</span>
                            <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-xs">
                              {TYPE_LABEL[s.type]}
                            </span>
                          </span>
                          <span className="mt-0.5 block text-xs text-ink-soft">{s.reason}</span>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}

            {chat.isPending && (
              <p role="status" className="text-sm font-semibold text-ink-soft">
                EcoGuide is thinking…
              </p>
            )}

            {chat.error && (
              <p role="alert" className="border-l-4 border-danger bg-white p-2.5 text-sm text-ink">
                {chat.error.message}
              </p>
            )}
            <div ref={endRef} />
          </div>

          <form onSubmit={onFormSubmit} className="flex items-center gap-2 border-t border-line bg-white p-3">
            <label htmlFor={inputId} className="sr-only">
              Ask EcoGuide
            </label>
            <input
              ref={inputRef}
              id={inputId}
              type="text"
              maxLength={2000}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about topics, quizzes, or activities…"
              className="field min-h-10! py-1.5! text-sm"
            />
            <button
              type="submit"
              disabled={chat.isPending || !input.trim()}
              className="btn min-h-10! px-4! py-1.5! text-sm"
            >
              Send
            </button>
          </form>
        </section>
      )}
    </>
  )
}
