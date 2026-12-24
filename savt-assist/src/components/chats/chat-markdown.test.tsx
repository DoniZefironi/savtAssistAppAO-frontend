import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ChatMessage } from '@/types'
import { ChatMarkdown, safeMarkdownUrl } from './chat-markdown'
import { MessageBubble } from './message-bubble'

function renderMd(content: string, variant: 'bot' | 'own' | 'other' = 'bot'): string {
  return renderToStaticMarkup(<ChatMarkdown content={content} variant={variant} />)
}

describe('safeMarkdownUrl', () => {
  it('разрешает только http:// и https://', () => {
    expect(safeMarkdownUrl('https://helper.savt.by/docs')).toBe('https://helper.savt.by/docs')
    expect(safeMarkdownUrl('http://example.com/a?b=1')).toBe('http://example.com/a?b=1')
  })

  it('блокирует небезопасные и относительные схемы', () => {
    expect(safeMarkdownUrl('javascript:alert(1)')).toBe('')
    expect(safeMarkdownUrl('JAVASCRIPT:alert(1)')).toBe('')
    expect(safeMarkdownUrl('data:text/html,<script>alert(1)</script>')).toBe('')
    expect(safeMarkdownUrl('vbscript:msgbox(1)')).toBe('')
    expect(safeMarkdownUrl('mailto:test@example.com')).toBe('')
    expect(safeMarkdownUrl('//evil.example/path')).toBe('')
    expect(safeMarkdownUrl('/relative/path')).toBe('')
  })
})

describe('ChatMarkdown', () => {
  it('рендерит базовое форматирование: жирный, курсив, списки, цитаты, код, заголовки и одиночные переносы', () => {
    const md = [
      '### Проверка питания',
      'Первая строка\nВторая строка с **жирным**, *курсивом* и `26_001/1/data`.',
      '',
      '- Пункт один',
      '- Пункт два',
      '',
      '1. Шаг первый',
      '2. Шаг второй',
      '',
      '> Выдержка из паспорта ШУ',
    ].join('\n')

    const html = renderMd(md, 'bot')
    expect(html).toContain('<strong class="font-semibold">жирным</strong>')
    expect(html).toContain('<em class="italic">курсивом</em>')
    expect(html).toContain('<code')
    expect(html).toContain('26_001/1/data')
    expect(html).toContain('<ul')
    expect(html).toContain('<ol')
    expect(html).toContain('<blockquote')
    expect(html).toContain('border-l-2')
    expect(html).toContain('<br/>')
    // Заголовки рендерятся компактным <p> с font-semibold, а не гигантским h1/h2/h3
    expect(html).toContain('Проверка питания')
    expect(html).not.toContain('<h3')
    expect(html).toContain('text-left')
  })

  it('экранирует сырой HTML и не допускает XSS', () => {
    const html = renderMd('Привет <script>alert(1)</script> <img src="x" onerror="alert(2)">', 'bot')
    expect(html).not.toContain('<script')
    expect(html).not.toContain('<img')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).toContain('&lt;img src=&quot;x&quot; onerror=&quot;alert(2)&quot;&gt;')
  })

  it('разрешает безопасные ссылки с target=_blank rel=noopener noreferrer и блокирует javascript:/data:', () => {
    const ok = renderMd('[Документация](https://helper.savt.by/kb) и https://savt.by.', 'bot')
    expect(ok).toContain('href="https://helper.savt.by/kb"')
    expect(ok).toContain('href="https://savt.by/"')
    expect(ok).toContain('target="_blank"')
    expect(ok).toContain('rel="noopener noreferrer"')

    const bad = renderMd('[Клик](javascript:alert(1)) и [Файл](data:text/html,hi)', 'bot')
    expect(bad).not.toContain('<a ')
    expect(bad).not.toContain('javascript:')
    expect(bad).not.toContain('data:text/html')
    expect(bad).toContain('Клик')
    expect(bad).toContain('Файл')
  })

  it('не ломает подчёркивания внутри технических номеров', () => {
    const html = renderMd('Шкаф 26_218-2 и топик 26_001_1/data', 'bot')
    expect(html).toContain('26_218-2')
    expect(html).toContain('26_001_1/data')
    expect(html).not.toContain('<em')
  })
})

describe('MessageBubble (бот Ася)', () => {
  it('выравнивает текст, списки и цитаты Аси по левому краю, оставляя шапку и время по центру', () => {
    const msg: ChatMessage = {
      id: 10,
      chat_id: 1,
      sender_id: 99,
      sender_name: 'Ася',
      text: '**Ответ:**\n> Выдержка из паспорта\n\n- Пункт 1',
      created_at: '2026-12-24T10:00:00Z',
      is_read: true,
      reply_to_message_id: null,
      edited_at: null,
      deleted_at: null,
      attachments: [],
      reactions: [],
    }
    const html = renderToStaticMarkup(
      <MessageBubble
        message={msg}
        isOwn={false}
        isBot
        showAvatar={false}
        showName={false}
        isLastInGroup
      />
    )
    expect(html).toContain('Ася')
    expect(html).toContain('text-left')
    expect(html).toContain('<strong')
    expect(html).toContain('<blockquote')
    expect(html).toContain('<ul')
    expect(html).not.toContain('whitespace-pre-wrap leading-relaxed text-center')
  })
})
