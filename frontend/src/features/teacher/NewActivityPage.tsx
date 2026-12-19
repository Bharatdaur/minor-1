import { useCallback, useState } from 'react'
import { useSession } from '../auth/session-hooks'
import { ActivityEditor } from './ActivityEditor'
import { blankDraft, type Draft } from './draft'

// Kept for this tab only, so a shared school computer does not pass drafts on.
const draftKey = (email: string) => `ecoquest_draft:${email}`
function readDraft(email: string): Draft {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(draftKey(email)) ?? 'null')
    if (saved && typeof saved === 'object' && Array.isArray((saved as Draft).questions) && (saved as Draft).questions.length) {
      return { ...blankDraft(), ...(saved as Draft) }
    }
  } catch { /* unreadable draft: start again */ }
  return blankDraft()
}

export default function NewActivityPage() {
  const email = useSession().session?.email ?? ''
  const [start] = useState(() => readDraft(email))
  const keep = useCallback((draft: Draft) => {
    try { sessionStorage.setItem(draftKey(email), JSON.stringify(draft)) } catch { /* storage blocked */ }
  }, [email])
  const forget = () => {
    try { sessionStorage.removeItem(draftKey(email)) } catch { /* storage blocked */ }
  }
  return <ActivityEditor start={start} onChange={keep} onPublished={forget} />
}
