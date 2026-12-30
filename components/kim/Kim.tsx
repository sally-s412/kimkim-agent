'use client'
import { useEffect, useId, useImperativeHandle, useRef, type Ref } from 'react'

export type Mood =
  | 'idle' | 'happy' | 'listening' | 'thinking' | 'working' | 'speaking'
  | 'curious' | 'skeptical' | 'sleepy' | 'success' | 'error' | 'excited'

/** One number per moving part. Angles in degrees, eyes in drawing units, lids 0 open to 1 shut. */
type Face = { earL: number; earR: number; x: number; y: number; lidL: number; lidR: number; jaw: number; lean: number; lift: number }
const rest: Face = { earL: 0, earR: 0, x: 0, y: 0, lidL: 0, lidR: 0, jaw: 0, lean: 0, lift: 0 }
const FACES: Record<Mood, Partial<Face>> = {
  idle: {},
  happy: { lidL: 0.24, lidR: 0.24, jaw: 1.2, earL: 1, earR: 1 },
  listening: { earL: -2.5, earR: -2.5, lean: 3.5, lidL: -0.05, lidR: -0.05 },
  thinking: { x: -7, y: -7, lean: -2.5, earL: 2, lidR: 0.2 },
  working: { y: 7, x: -3, lidL: 0.26, lidR: 0.26, earL: 1.5, earR: 1.5 },
  speaking: { earL: -1 },
  curious: { lean: 6, earL: -3, earR: 2, x: 4 },
  skeptical: { x: 9, y: 0, lidL: 0.5, lidR: 0.44, lean: -2, earR: 2.5 },
  sleepy: { lidL: 0.78, lidR: 0.8, earL: 4, earR: 4, lift: 8 },
  success: { lidL: 0.2, lidR: 0.2, jaw: 2.6, earL: -2, earR: -2, lift: -6 },
  error: { x: -8, y: 4, lidL: 0.12, lidR: 0.3, earL: 5, earR: 4, lean: -4 },
  excited: { jaw: 3, earL: -3, earR: -3, lift: -10 },
}

const EYES = {
  l: { x0: 90, y0: 655, x1: 187, y1: 650, open: 535, shut: 726, lid: [77, 568, 123, 140], iris: [90, 597, 98, 98] },
  r: { x0: 455, y0: 713, x1: 577, y1: 692, open: 580, shut: 776, lid: [444, 617, 145, 139], iris: [470, 642, 104, 104] },
} as const

export type KimHandle = { react(kind?: 'touch' | 'sound'): void }
type Props = {
  mood?: Mood
  /** Where Kim looks: a point on the page, or nothing for free wandering. */
  follow?: boolean
  talking?: boolean
  /** Visible part of the drawing: the bust, or only the eyes and ears. */
  crop?: 'bust' | 'face' | 'peek'
  className?: string
  ref?: Ref<KimHandle>
  label?: string
}
const VIEW = { bust: '-40 -30 1010 1780', face: '-40 -30 990 1330', peek: '-30 -30 970 900' }

export function Kim({ mood = 'idle', follow = false, talking = false, crop = 'bust', className, ref, label = 'Kim' }: Props) {
  const id = useId()
  const svg = useRef<SVGSVGElement>(null)
  const input = useRef({ mood, follow, talking })
  const pulse = useRef({ touch: 0, sound: 0 })
  useEffect(() => {
    input.current = { mood, follow, talking }
  }, [mood, follow, talking])
  useImperativeHandle(ref, () => ({
    react(kind = 'touch') {
      pulse.current[kind] = performance.now()
    },
  }))

  useEffect(() => {
    const root = svg.current!
    const part = (n: string) => root.querySelector<SVGElement>(`[data-p="${n}"]`)!
    const el = {
      all: part('all'), earL: part('earL'), earR: part('earR'), jaw: part('jaw'), irisL: part('irisL'), irisR: part('irisR'),
      clipL: part('clipL'), clipR: part('clipR'), lashL: part('lashL'), lashR: part('lashR'), lidL: part('lidL'), lidR: part('lidR'),
    }
    const calm = matchMedia('(prefers-reduced-motion: reduce)')
    const now: Face = { ...rest }
    const speed: Face = { ...rest }
    const pointer = { x: 0, y: 0, at: -1e9 }
    const next = { blink: 1800, shutUntil: 0, glance: 2500, gx: 0, gy: 0, ear: 3500, earUntil: 0, side: 1 }
    let last = performance.now()
    let frame = 0

    const lid = (e: (typeof EYES)['l' | 'r'], p: number) => {
      const c = e.open + (e.shut - e.open) * p
      const m = (e.x0 + e.x1) / 2
      return { clip: `M${e.x0 - 40} ${e.open - 60}V${e.y0}L${e.x0} ${e.y0}Q${m} ${c} ${e.x1} ${e.y1}H${e.x1 + 40}V${e.open - 60}Z`, lash: `M${e.x0} ${e.y0}Q${m} ${c} ${e.x1} ${e.y1}` }
    }
    const draw = () => {
      el.all.setAttribute('transform', `translate(0 ${now.lift.toFixed(2)}) rotate(${now.lean.toFixed(3)} 330 1700)`)
      el.earL.setAttribute('transform', `rotate(${-now.earL.toFixed(3)} 175 455)`)
      el.earR.setAttribute('transform', `rotate(${now.earR.toFixed(3)} 620 510)`)
      el.jaw.setAttribute('transform', `rotate(${-now.jaw.toFixed(3)} 516 952)`)
      const eye = `translate(${now.x.toFixed(2)} ${now.y.toFixed(2)})`
      el.irisL.setAttribute('transform', eye)
      el.irisR.setAttribute('transform', eye)
      for (const s of ['l', 'r'] as const) {
        const p = Math.min(1, s === 'l' ? now.lidL : now.lidR)
        const shape = lid(EYES[s], Math.max(0, p))
        const [clip, lash, fur] = s === 'l' ? [el.clipL, el.lashL, el.lidL] : [el.clipR, el.lashR, el.lidR]
        clip.setAttribute('d', shape.clip)
        lash.setAttribute('d', shape.lash)
        const shown = String(Math.min(1, Math.max(0, p * 7 - 0.2)).toFixed(2))
        lash.setAttribute('opacity', shown)
        fur.setAttribute('opacity', shown)
      }
    }
    const goal = (t: number): Face => {
      const { mood, follow, talking } = input.current
      const g: Face = { ...rest, ...FACES[mood] }
      const free = mood === 'idle' || mood === 'happy' || mood === 'speaking' || mood === 'listening' || mood === 'curious'
      if (follow && free && t - pointer.at < 2600) {
        const b = root.getBoundingClientRect()
        g.x += Math.max(-9, Math.min(9, (pointer.x - (b.left + b.width / 2)) / 26))
        g.y += Math.max(-7, Math.min(8, (pointer.y - (b.top + b.height * 0.4)) / 30))
      } else if (free) {
        g.x += next.gx
        g.y += next.gy
      }
      if (t < next.shutUntil) g.lidL = g.lidR = 1
      if (t < next.earUntil) g[next.side > 0 ? 'earL' : 'earR'] += 4.5 * Math.sin((next.earUntil - t) / 26)
      if (talking) g.jaw += 1.7 + 1.7 * Math.sin(t / 58) * Math.sin(t / 173 + 1)
      if (mood === 'thinking') g.x += 5 * Math.sin(t / 900)
      if (mood === 'working') g.x += 6 * Math.sin(t / 420)
      if (mood === 'excited') g.earL += 2.5 * Math.sin(t / 70)
      const touch = t - pulse.current.touch
      if (touch < 900) {
        const f = 1 - touch / 900
        g.lidL = Math.max(g.lidL, 0.75 * f)
        g.lidR = Math.max(g.lidR, 0.75 * f)
        g.lean += 4 * f
        g.earL += 5 * f * Math.sin(touch / 45)
        g.earR += 5 * f * Math.sin(touch / 45 + 1)
        g.jaw += 2 * f
      }
      const sound = t - pulse.current.sound
      if (sound < 420) {
        g.earL -= 4 * (1 - sound / 420)
        g.earR -= 4 * (1 - sound / 420)
      }
      g.lift += 3 * Math.sin(t / 1500)
      return g
    }
    const tick = (t: number) => {
      const dt = Math.min(0.034, (t - last) / 1000)
      last = t
      if (t > next.blink) {
        next.shutUntil = t + 110
        next.blink = t + (Math.random() < 0.18 ? 260 : 2200 + Math.random() * 4200)
      }
      if (t > next.glance) {
        const away = Math.random() < 0.45
        next.gx = away ? (Math.random() - 0.5) * 16 : 0
        next.gy = away ? (Math.random() - 0.6) * 9 : 0
        next.glance = t + (away ? 700 : 1600) + Math.random() * 2600
      }
      if (t > next.ear) {
        next.side = Math.random() < 0.5 ? 1 : -1
        next.earUntil = t + 330
        next.ear = t + 4200 + Math.random() * 7000
      }
      const g = goal(t)
      for (const k of Object.keys(now) as (keyof Face)[]) {
        const quick = k === 'lidL' || k === 'lidR' || k === 'jaw'
        const stiff = quick ? 1500 : k === 'x' || k === 'y' ? 420 : 130
        const damp = 2 * Math.sqrt(stiff) * (quick ? 1 : 0.72)
        speed[k] += ((g[k] - now[k]) * stiff - speed[k] * damp) * dt
        now[k] += speed[k] * dt
      }
      draw()
      frame = requestAnimationFrame(tick)
    }
    const still = () => {
      Object.assign(now, rest, FACES[input.current.mood])
      draw()
    }
    let calmTimer: ReturnType<typeof setInterval> | undefined
    const start = () => {
      cancelAnimationFrame(frame)
      clearInterval(calmTimer)
      if (calm.matches) {
        still()
        calmTimer = setInterval(still, 300)
      } else if (!document.hidden) {
        last = performance.now()
        frame = requestAnimationFrame(tick)
      }
    }
    const move = (e: PointerEvent) => Object.assign(pointer, { x: e.clientX, y: e.clientY, at: performance.now() })
    window.addEventListener('pointermove', move, { passive: true })
    window.addEventListener('pointerdown', move, { passive: true })
    document.addEventListener('visibilitychange', start)
    calm.addEventListener('change', start)
    start()
    return () => {
      cancelAnimationFrame(frame)
      clearInterval(calmTimer)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerdown', move)
      document.removeEventListener('visibilitychange', start)
      calm.removeEventListener('change', start)
    }
  }, [])

  const img = (name: string, [x, y, w, h]: readonly number[]) => <image href={`/kim/smile-${name}.webp`} x={x} y={y} width={w} height={h} />
  return (
    <svg ref={svg} viewBox={VIEW[crop]} className={className} role="img" aria-label={label} preserveAspectRatio="xMidYMin meet">
      <defs>
        <clipPath id={id + 'l'}><path data-p="clipL" /></clipPath>
        <clipPath id={id + 'r'}><path data-p="clipR" /></clipPath>
      </defs>
      <g data-p="all">
        <g data-p="earL">{img('ear-l', [0, 0, 340, 590])}</g>
        <g data-p="earR">{img('ear-r', [479, 115, 433, 591])}</g>
        {img('body', [0, 0, 912, 1906])}
        <g data-p="irisL">{img('iris-l', EYES.l.iris)}</g>
        <g data-p="irisR">{img('iris-r', EYES.r.iris)}</g>
        <g data-p="lidL" opacity="0" clipPath={`url(#${id}l)`}>{img('lid-l', EYES.l.lid)}</g>
        <g data-p="lidR" opacity="0" clipPath={`url(#${id}r)`}>{img('lid-r', EYES.r.lid)}</g>
        <g fill="none" stroke="#2c1a14" strokeWidth="5" strokeLinecap="round">
          <path data-p="lashL" />
          <path data-p="lashR" />
        </g>
        <g data-p="jaw">{img('jaw', [145, 940, 385, 231])}</g>
      </g>
    </svg>
  )
}

/** Still portraits for moments that deserve a whole scene. */
export const POSES = {
  smile: ['cuoi', 'Kim đang cười'], side: ['liec-mat', 'Kim liếc mắt'], fish: ['ngam-ca', 'Kim ngậm con cá'], sing: ['hat', 'Kim hát'],
  camera: ['chup-anh', 'Kim đeo máy ảnh'], read: ['doc-sach', 'Kim đọc sách'], crown: ['vuong-mien', 'Kim đội vương miện'],
  sleep: ['ngu', 'Kim đang ngủ'], tilt: ['nghieng-dau', 'Kim nghiêng đầu'], yawn: ['ngap', 'Kim ngáp'], lick: ['liem-mep', 'Kim liếm mép'],
  blanket: ['quan-chan', 'Kim nằm trên chăn'], run: ['chay', 'Kim chạy về với con cá'], bow: ['cui-chao', 'Kim rủ chơi bóng'],
  beg: ['xin', 'Kim đứng xin bánh'], belly: ['nam-ngua', 'Kim nằm ngửa'], laptop: ['laptop', 'Kim làm việc với laptop'],
  towel: ['tam', 'Kim quấn khăn tắm'], box: ['trong-hop', 'Kim ngồi trong hộp'], shades: ['kinh-ram', 'Kim đeo kính râm'],
  tet: ['tet', 'Kim mặc áo Tết'], pool: ['ho-boi', 'Kim đi bơi'], halloween: ['halloween', 'Kim đội mũ phù thuỷ'], winter: ['mua-dong', 'Kim quàng khăn len'],
} as const
export type Pose = keyof typeof POSES
export function KimPose({ pose, className = '' }: { pose: Pose; className?: string }) {
  return <img src={`/kim/${POSES[pose][0]}.webp`} alt={POSES[pose][1]} className={'kim-pose ' + className} draggable={false} />
}
