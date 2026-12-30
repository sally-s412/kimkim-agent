'use client'
export default function Broken({ reset }: { reset(): void }) {
  return (
    <main className="page-center">
      <div className="empty"><img className="kim-pose" src="/kim/trong-hop.webp" alt="Kim ngồi trong hộp" /><h2>Có gì đó vừa vỡ</h2><p>Dữ liệu của bạn không bị ảnh hưởng.</p></div>
      <button className="btn" onClick={reset}>Mở lại</button>
    </main>
  )
}
