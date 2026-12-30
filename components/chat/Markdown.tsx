'use client'
import { Check, Copy } from 'lucide-react'
import { memo, useRef, useState, type ComponentProps } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

function Code(props: ComponentProps<'pre'>) {
  const ref = useRef<HTMLPreElement>(null)
  const [done, setDone] = useState(false)
  return (
    <div className="code">
      <button
        className="icon" aria-label={done ? 'Đã chép' : 'Chép mã'}
        onClick={async () => { await navigator.clipboard.writeText(ref.current!.innerText); setDone(true); setTimeout(() => setDone(false), 1500) }}
      >{done ? <Check /> : <Copy />}</button>
      <pre ref={ref} tabIndex={0}>{props.children}</pre>
    </div>
  )
}
const parts = {
  pre: Code,
  table: (p: ComponentProps<'table'>) => <div className="table" tabIndex={0}><table>{p.children}</table></div>,
  a: (p: ComponentProps<'a'>) => <a href={p.href} target="_blank" rel="noopener noreferrer">{p.children}</a>,
  // A remote picture would tell its host that you read this message, so show a link instead.
  img: (p: ComponentProps<'img'>) => (typeof p.src === 'string' ? <a href={p.src} target="_blank" rel="noopener noreferrer">{p.alt || 'Mở ảnh'}</a> : null),
}
export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return <div className="md"><ReactMarkdown remarkPlugins={[remarkGfm]} components={parts}>{text}</ReactMarkdown></div>
})
