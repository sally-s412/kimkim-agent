'use client'
import type { DocPart } from '../shared/types'

export const ACCEPT = '.pdf,.docx,.xlsx,.csv,.txt,.md,.png,.jpg,.jpeg,.webp,image/*'
const LIMIT = 48_000
export type Attachment = { id: string; name: string } & (
  | { type: 'doc'; doc: DocPart }
  | { type: 'image'; preview: string; blob: Blob }
)
export class AttachError extends Error {}

const cut = (name: string, kind: string, raw: string): DocPart => {
  const text = raw.replace(/\u0000/g, '').replace(/\n{3,}/g, '\n\n').trim()
  if (!text) throw new AttachError(kind === 'PDF' ? `“${name}” là bản quét, không có chữ để đọc. Hãy gửi ảnh chụp trang cần đọc.` : `“${name}” không có chữ để đọc.`)
  return { name, kind, text: text.slice(0, LIMIT), truncated: text.length > LIMIT || undefined }
}

async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null)
  if (!img) throw new AttachError(`Không mở được ảnh “${file.name}”.`)
  const k = Math.min(1, 1400 / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * k)
  c.height = Math.round(img.height * k)
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, c.width, c.height)
  g.drawImage(img, 0, 0, c.width, c.height)
  for (const q of [0.82, 0.65, 0.45]) {
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', q))
    if (b && b.size < 1_000_000) return b
  }
  throw new AttachError(`Ảnh “${file.name}” quá lớn.`)
}

/** Documents are read here on the device; only their text is sent with the question. */
export async function readAttachment(file: File): Promise<Attachment> {
  const id = crypto.randomUUID()
  const name = file.name.slice(0, 180) || 'Tệp'
  const ext = name.toLowerCase().split('.').pop() ?? ''
  if (file.size > 25_000_000) throw new AttachError(`“${name}” lớn hơn 25 MB.`)
  if (file.type.startsWith('image/') || /^(png|jpe?g|webp)$/.test(ext)) {
    const blob = await shrink(file)
    return { id, name, type: 'image', blob, preview: URL.createObjectURL(blob) }
  }
  try {
    if (['txt', 'md', 'markdown', 'csv'].includes(ext)) return { id, name, type: 'doc', doc: cut(name, ext === 'csv' ? 'CSV' : ext === 'txt' ? 'TXT' : 'Markdown', await file.text()) }
    if (ext === 'docx') {
      const mammoth = await import('mammoth')
      const r = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })
      return { id, name, type: 'doc', doc: cut(name, 'Word', r.value) }
    }
    if (ext === 'xlsx') {
      const { default: readSheets } = await import('read-excel-file/browser')
      const sheets = (await readSheets(file)) as unknown as { sheet: string; data: unknown[][] }[]
      const text = sheets
        .map((s) => `# ${s.sheet}\n` + s.data.map((r) => r.map((c) => (c instanceof Date ? c.toISOString().slice(0, 10) : String(c ?? '').replace(/\s+/g, ' '))).join(' | ')).join('\n'))
        .join('\n\n')
      return { id, name, type: 'doc', doc: cut(name, 'Excel', text) }
    }
    if (ext === 'pdf') {
      const pdf = await import('pdfjs-dist')
      pdf.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'
      const task = pdf.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
      const d = await task.promise
      let text = ''
      for (let i = 1; i <= d.numPages && text.length <= LIMIT; i++) {
        const page = await (await d.getPage(i)).getTextContent()
        const body = page.items.map((t) => ('str' in t ? t.str + (t.hasEOL ? '\n' : '') : '')).join('')
        if (body.trim()) text += `\n[Trang ${i}]\n${body}\n`
      }
      await task.destroy()
      return { id, name, type: 'doc', doc: cut(name, 'PDF', text) }
    }
  } catch (e) {
    if (e instanceof AttachError) throw e
    throw new AttachError(`Không đọc được “${name}”. Tệp có thể bị khoá hoặc hỏng.`)
  }
  throw new AttachError('Kim đọc được PDF, Word, Excel, CSV, TXT, Markdown và ảnh.')
}
