import { memo, useState, type ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import { Check, Copy } from 'lucide-react'

function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (node && typeof node === 'object' && 'props' in node) return textOf((node as { props: { children?: ReactNode } }).props.children)
  return ''
}

export function CopyButton({ text, label = 'Copiar', className }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className={className ?? 'flex items-center gap-1 rounded-md px-2 py-1 text-[0.7rem] text-muted hover:bg-white/6 hover:text-fg'}
      onClick={async () => {
        await navigator.clipboard.writeText(text)
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1500)
      }}
      aria-label={label}
      title={label}
    >
      {copied ? <Check size={13} className="text-accent" /> : <Copy size={13} />}
      {copied ? 'Copiado' : label}
    </button>
  )
}

function CodeBlock({ children, className }: { children?: ReactNode; className?: string }) {
  const lang = /language-([\w+#-]+)/.exec(className ?? '')?.[1] ?? 'texto'
  const code = textOf(children).replace(/\n$/, '')
  return (
    <div className="my-3 overflow-hidden rounded-2xl border border-line bg-[#060b09]/90">
      <div className="flex items-center justify-between border-b border-line px-3 py-1.5">
        <span className="font-mono text-[0.7rem] tracking-wide text-accent uppercase">{lang}</span>
        <CopyButton text={code} />
      </div>
      <pre className="selectable overflow-x-auto px-4 py-3">
        <code className={className}>{children}</code>
      </pre>
    </div>
  )
}

/** Renderizado Markdown con GFM y resaltado de sintaxis. */
export const Markdown = memo(function Markdown({ content }: { content: string }) {
  return (
    <div className="prose-edward selectable">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeHighlight, { detect: true, ignoreMissing: true }]]}
        components={{
          pre: ({ children }) => <>{children}</>,
          code: ({ className, children, ...rest }) => {
            const isBlock = /language-/.test(className ?? '') || textOf(children).includes('\n')
            if (isBlock) return <CodeBlock className={className}>{children}</CodeBlock>
            return (
              <code className={className} {...rest}>
                {children}
              </code>
            )
          },
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer">
              {children}
            </a>
          )
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
})
