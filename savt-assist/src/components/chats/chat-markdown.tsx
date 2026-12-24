'use client'

import React, { useMemo } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkBreaks from 'remark-breaks'
import { cn } from '@/lib/utils'

export type ChatMarkdownVariant = 'bot' | 'own' | 'other'

interface Props {
  content: string
  variant: ChatMarkdownVariant
  fontSize?: number
  textColor?: string
  className?: string
}

const BARE_URL_RE = /https?:\/\/[^\s<>()]+/g
const TRAILING_PUNCT_RE = /[.,;:!?]+$/

// Разрешаем только явные http:// и https:// — всё остальное (javascript:,
// data:, mailto:, protocol-relative //evil.com, относительные пути) режем.
export function safeMarkdownUrl(url: string): string {
  const trimmed = url.trim()
  if (!trimmed) return ''
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href
    }
    return ''
  } catch {
    return ''
  }
}

interface MdastNode {
  type: string
  value?: string
  url?: string
  children?: MdastNode[]
}

// Лёгкий remark-плагин для автоссылок: превращает голые http(s)://... внутри
// текстовых узлов в link-узлы, не трогая уже оформленные ссылки и блоки кода.
function remarkAutoLinks() {
  return (tree: MdastNode) => {
    const visit = (node: MdastNode) => {
      if (!node.children || node.type === 'link' || node.type === 'code' || node.type === 'inlineCode') return

      const next: MdastNode[] = []
      let changed = false

      for (const child of node.children) {
        if (child.type !== 'text' || !child.value || !child.value.includes('http')) {
          visit(child)
          next.push(child)
          continue
        }

        const text = child.value
        BARE_URL_RE.lastIndex = 0
        let last = 0
        let match: RegExpExecArray | null

        while ((match = BARE_URL_RE.exec(text)) !== null) {
          const raw = match[0]
          const cleaned = raw.replace(TRAILING_PUNCT_RE, '')
          const safe = safeMarkdownUrl(cleaned)
          if (!safe) continue

          changed = true
          if (match.index > last) {
            next.push({ type: 'text', value: text.slice(last, match.index) })
          }
          next.push({
            type: 'link',
            url: safe,
            children: [{ type: 'text', value: cleaned }],
          })
          last = match.index + cleaned.length
        }

        if (last === 0) {
          next.push(child)
        } else if (last < text.length) {
          next.push({ type: 'text', value: text.slice(last) })
        }
      }

      if (changed) node.children = next
    }

    visit(tree)
  }
}

const REMARK_PLUGINS = [remarkBreaks, remarkAutoLinks]

function hexToRgba(hex: string, alpha: number): string | undefined {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return undefined
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return `rgba(${r},${g},${b},${alpha})`
}

export const ChatMarkdown = React.memo(function ChatMarkdown({
  content,
  variant,
  fontSize,
  textColor,
  className,
}: Props) {
  const components = useMemo<Components>(() => {
    const customBorder = textColor ? hexToRgba(textColor, 0.45) : undefined
    const customQuoteBg = textColor ? hexToRgba(textColor, 0.08) : undefined
    const customQuoteText = textColor ? hexToRgba(textColor, 0.8) : undefined
    const customCodeBg = textColor ? hexToRgba(textColor, 0.14) : undefined

    const linkClass = cn(
      'underline underline-offset-2 hover:opacity-80 break-all',
      !textColor && (
        variant === 'own'
          ? 'text-white/95'
          : variant === 'bot'
            ? 'text-indigo-700 dark:text-indigo-300'
            : 'text-[#1B3A72] dark:text-blue-400'
      )
    )

    const quoteClass = cn(
      'border-l-2 pl-2.5 pr-2 py-1 my-1.5 first:mt-0 last:mb-0 rounded-r-md text-left',
      !textColor && (
        variant === 'bot'
          ? 'border-indigo-400/70 dark:border-indigo-400/50 bg-indigo-100/45 dark:bg-indigo-950/35 text-slate-600 dark:text-slate-300/85'
          : variant === 'own'
            ? 'border-white/50 bg-white/10 text-white/80'
            : 'border-slate-300 dark:border-slate-500 bg-slate-100/70 dark:bg-slate-600/35 text-slate-600 dark:text-slate-300'
      )
    )

    const quoteStyle: React.CSSProperties | undefined = textColor
      ? { borderColor: customBorder, backgroundColor: customQuoteBg, color: customQuoteText }
      : undefined

    const codeBgClass = !textColor
      ? variant === 'bot'
        ? 'bg-indigo-100/80 dark:bg-indigo-950/60'
        : variant === 'own'
          ? 'bg-white/15'
          : 'bg-slate-100 dark:bg-slate-600/60'
      : undefined

    const codeStyle: React.CSSProperties | undefined = customCodeBg
      ? { backgroundColor: customCodeBg }
      : undefined

    const heading = (sizeClass: string) => {
      const Heading = ({ children }: { children?: React.ReactNode }) => (
        <p className={cn(sizeClass, 'font-semibold leading-snug mt-2 first:mt-0 mb-1 last:mb-0 text-left')}>
          {children}
        </p>
      )
      return Heading
    }

    return {
      p: ({ children }) => (
        <p className="mb-1.5 last:mb-0 leading-relaxed text-left">{children}</p>
      ),
      h1: heading('text-[1.03em]'),
      h2: heading('text-[1em]'),
      h3: heading('text-[0.96em]'),
      h4: heading('text-[0.95em]'),
      h5: heading('text-[0.95em]'),
      h6: heading('text-[0.95em]'),
      strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
      em: ({ children }) => <em className="italic">{children}</em>,
      ul: ({ children }) => (
        <ul className="list-disc pl-4 my-1.5 first:mt-0 last:mb-0 space-y-0.5 text-left">{children}</ul>
      ),
      ol: ({ children }) => (
        <ol className="list-decimal pl-5 my-1.5 first:mt-0 last:mb-0 space-y-0.5 text-left">{children}</ol>
      ),
      li: ({ children }) => (
        <li className="leading-relaxed [&>p]:mb-0.5 [&>p:last-child]:mb-0">{children}</li>
      ),
      blockquote: ({ children }) => (
        <blockquote className={quoteClass} style={quoteStyle}>
          {children}
        </blockquote>
      ),
      pre: ({ children }) => (
        <pre
          className={cn(
            'overflow-x-auto rounded-lg px-2.5 py-1.5 my-1.5 first:mt-0 last:mb-0 font-mono text-[0.88em] leading-snug text-left [&>code]:bg-transparent [&>code]:p-0 [&>code]:rounded-none',
            codeBgClass
          )}
          style={codeStyle}
        >
          {children}
        </pre>
      ),
      code: ({ children, className: codeClassName }) => (
        <code
          className={cn('font-mono text-[0.9em] px-1 py-0.5 rounded break-words', codeBgClass, codeClassName)}
          style={codeStyle}
        >
          {children}
        </code>
      ),
      hr: () => <hr className="my-2 border-current opacity-15" />,
      a: ({ href, children }) => {
        const safe = href ? safeMarkdownUrl(href) : ''
        if (!safe) return <span>{children}</span>
        return (
          <a
            href={safe}
            target="_blank"
            rel="noopener noreferrer"
            className={linkClass}
            onClick={(e) => e.stopPropagation()}
          >
            {children}
          </a>
        )
      },
      // Не рендерим внешние изображения из Markdown — в чате фото приходят
      // через attachments; здесь показываем только alt-текст.
      img: ({ alt }) => (alt ? <span>{alt}</span> : null),
    }
  }, [variant, textColor])

  return (
    <div
      className={cn('text-sm text-left leading-relaxed wrap-break-word min-w-0', className)}
      style={{
        ...(fontSize ? { fontSize: `${fontSize}px` } : {}),
        ...(textColor ? { color: textColor } : {}),
      }}
    >
      {/* Без rehype-raw: любой сырой HTML экранируется как текст, XSS исключён */}
      <ReactMarkdown
        remarkPlugins={REMARK_PLUGINS}
        urlTransform={safeMarkdownUrl}
        components={components}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
})
