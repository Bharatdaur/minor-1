export const MAX_EVIDENCE = 2000

const LOOKS_LIKE_LINK = /^([a-z][a-z0-9+.-]*:|www\.)\S*$/i

/** A safe web link, or null if the text is not one. */
export function webLink(text: string): URL | null {
  try {
    const url = new URL(text.trim())
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : null
  } catch {
    return null
  }
}

/** What is wrong with the proof, or null if it can be sent. */
export function evidenceProblem(text: string): string | null {
  const proof = text.trim()
  if (!proof) return 'Add a link or describe what you did.'
  if (proof.length > MAX_EVIDENCE) return `Keep it under ${MAX_EVIDENCE} characters.`
  if (LOOKS_LIKE_LINK.test(proof) && !webLink(proof)) return 'That link is incomplete. It should start with https://'
  return null
}
