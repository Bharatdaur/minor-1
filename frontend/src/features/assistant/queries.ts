import { useMutation } from '@tanstack/react-query'
import { refreshSession, request } from '../../lib/api/client'
import { chatResponseSchema, type ChatResponse } from '../../lib/api/schemas'
import { sessionStore } from '../../lib/api/session'

export type ChatTurn = { role: 'user' | 'model'; text: string }

export type ChatPayload = {
  message: string
  activity_slug?: string
  history?: ChatTurn[]
}

const EXPIRY_BUFFER_MS = 15_000

export async function sendChatMessage(payload: ChatPayload): Promise<ChatResponse> {
  const current = sessionStore.get()
  if (current?.exp && current.exp * 1000 - Date.now() < EXPIRY_BUFFER_MS) {
    await refreshSession().catch(() => {})
  }
  const active = sessionStore.get()
  return request('/ai/chat', chatResponseSchema, {
    method: 'POST',
    body: payload,
    auth: active !== null,
  })
}

export function useAiChat() {
  return useMutation({
    mutationFn: sendChatMessage,
  })
}
