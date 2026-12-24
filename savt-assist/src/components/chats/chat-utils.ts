import type { Chat } from '@/types'

function truncate(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n).trimEnd()}…` : s
}

export function stripMarkdown(text: string | null | undefined): string {
  if (!text) return ''

  let out = text
    // Ограждённые блоки кода: убираем ```lang и закрывающие ```, оставляя содержимое
    .replace(/```[^\n]*\n?([\s\S]*?)```/g, '$1')
    // Изображения ![alt](url) и ссылки [label](url) -> текстовая подпись
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    // Цитаты (> ...), затем заголовки (#..######) и маркеры списков (- / * / +) в начале строк
    .replace(/^[ \t]*(?:>[ \t]?)+/gm, '')
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, '')
    .replace(/^[ \t]*[-*+][ \t]+/gm, '')
    // Инлайн-код `...`
    .replace(/`([^`\n]+)`/g, '$1')
    // Жирный+курсив, жирный, курсив, зачёркнутый
    .replace(/\*\*\*([\s\S]+?)\*\*\*/g, '$1')
    .replace(/\*\*([\s\S]+?)\*\*/g, '$1')
    .replace(/(^|[^\w])___([^_]+?)___(?=[^\w]|$)/g, '$1$2')
    .replace(/(^|[^\w])__([^_]+?)__(?=[^\w]|$)/g, '$1$2')
    .replace(/\*([^*\n]+?)\*/g, (match, inner: string) =>
      inner.startsWith(' ') || inner.endsWith(' ') ? match : inner
    )
    .replace(/(^|[^\w])_([^_\n]+?)_(?=[^\w]|$)/g, (match, prefix: string, inner: string) =>
      inner.startsWith(' ') || inner.endsWith(' ') ? match : `${prefix}${inner}`
    )
    .replace(/~~([^~\n]+?)~~/g, '$1')
    // Хвосты незакрытой разметки (например, если бэкенд обрезал last_message_text)
    .replace(/\*\*+/g, '')
    .replace(/`+/g, '')
    .replace(/(^|\s)\*(?=\S)/g, '$1')
    .replace(/(?<=\S)\*(?=\s|$)/g, '')

  out = out.replace(/\s+/g, ' ').trim()
  return out
}

export function chatDisplayName(chat: Chat): string {
  const user = chat.user_name ?? null
  if (chat.chat_type === 'cabinet') {
    const cabinet = chat.cabinet_name ?? `ШУ #${chat.id}`
    return chat.user_name ? `${cabinet} — ${chat.user_name}` : cabinet
  }
  if (chat.chat_type === 'project') {
    const project = chat.project_name ?? `Проект #${chat.id}`
    return user ? `${project} — ${user}` : project
  }
  if (chat.chat_type === 'notes') return user ? `Заметки — ${user}` : `Заметки #${chat.id}`
  if (chat.chat_type === 'support') return user ? `Поддержка — ${user}` : `Поддержка #${chat.id}`
  if (chat.chat_type === 'service_request') {
    const title = chat.service_request_description ? truncate(chat.service_request_description, 36) : `Заявка #${chat.id}`
    return user ? `${title} — ${user}` : title
  }
  return `Чат #${chat.id}`
}

// Порядок списка: ждущие оператора выше всех, среди них срочные (опасная
// ситуация) выше обычных, затем закреплённые, затем по времени последнего сообщения.
export function sortChats(chats: Chat[], urgentIds: ReadonlySet<number>): Chat[] {
  const isUrgent = (c: Chat) => c.operator_requested && urgentIds.has(c.id)
  return [...chats].sort((a, b) => {
    if (a.operator_requested && !b.operator_requested) return -1
    if (!a.operator_requested && b.operator_requested) return 1
    if (isUrgent(a) && !isUrgent(b)) return -1
    if (!isUrgent(a) && isUrgent(b)) return 1
    if (a.is_pinned && !b.is_pinned) return -1
    if (!a.is_pinned && b.is_pinned) return 1
    return new Date(b.last_message_at ?? 0).getTime() - new Date(a.last_message_at ?? 0).getTime()
  })
}
