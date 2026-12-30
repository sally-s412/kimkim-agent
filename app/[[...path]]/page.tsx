import { notFound } from 'next/navigation'
import { Root } from '@/components/app/Shell'

const VIEWS = ['today', 'memory', 'apps', 'activity', 'settings', 'tam']
export const dynamicParams = true
export const generateStaticParams = () => [{ path: [] }, ...VIEWS.map((v) => ({ path: [v] }))]
export default async function Page({ params }: { params: Promise<{ path?: string[] }> }) {
  const [view, id, more] = (await params).path ?? []
  const ok = !view || (VIEWS.includes(view) && !id) || (view === 'c' && /^[\w-]{1,100}$/.test(id ?? '') && !more)
  if (!ok) notFound()
  return <Root />
}
