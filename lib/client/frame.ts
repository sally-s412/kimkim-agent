/** Whether something under the finger can really scroll along the way the finger goes. */
function scrolls(from: EventTarget | null, sideways: boolean) {
  for (let e = from instanceof Element ? from : null; e && e !== document.body; e = e.parentElement) {
    const s = getComputedStyle(e)
    if (sideways ? e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(s.overflowX) : e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(s.overflowY)) return true
  }
  return false
}

/**
 * Keeps the app exactly on the screen, whatever the phone does with the page behind it.
 *
 * iOS slides the whole page up to show a field above the keyboard and, opened from the home
 * screen, often forgets to slide it back: the top then hides under the clock and a gap opens
 * at the bottom. So the page is put back whenever no keyboard is open, and a finger may only
 * move lists that really scroll, never the page itself.
 */
export function holdStill() {
  const v = window.visualViewport
  const root = document.documentElement
  const zoomed = () => !!v && v.scale > 1.05
  const keyboard = () => !!v && !zoomed() && window.innerHeight - v.height > 120
  const home = () => {
    if (keyboard() || zoomed()) return
    if (window.scrollY || document.body.scrollTop || (v && v.offsetTop)) {
      // With nothing to scroll, iOS ignores a plain scroll to the top. One spare pixel makes it listen.
      root.style.height = 'calc(100% + 1px)'
      window.scrollTo(0, 1)
      window.scrollTo(0, 0)
      document.body.scrollTop = 0
      root.style.height = ''
    }
  }
  const fit = () => {
    if (zoomed()) return
    const open = keyboard()
    const seen = v?.height ?? window.innerHeight
    // Opened from the home screen, iOS reports a height without the status bar although the page is drawn under it.
    const missing = window.screen.height - seen
    const full = !open && (navigator as { standalone?: boolean }).standalone && innerHeight > innerWidth && missing > 0 && missing < 70
    root.style.setProperty('--app-h', (full ? window.screen.height : seen) + 'px')
    root.style.setProperty('--app-y', (v?.offsetTop ?? 0) + 'px')
    root.toggleAttribute('data-keyboard', open)
  }
  let timers: ReturnType<typeof setTimeout>[] = []
  const now = () => { home(); fit() }
  /** The keyboard takes a moment to leave, and iOS moves the page at the start, the end, or after. */
  const settle = () => {
    timers.forEach(clearTimeout)
    now()
    timers = [60, 200, 450, 900].map((ms) => setTimeout(now, ms))
  }
  const blur = () => setTimeout(() => { if (!document.activeElement?.matches('input, textarea')) settle() }, 0)
  const shown = () => { if (!document.hidden) settle() }
  const slid = () => { if (window.scrollY) now(); else fit() }
  let from: Touch | null = null
  let hold = false
  const press = (e: TouchEvent) => { from = e.touches.length === 1 ? e.touches[0] : null; hold = false }
  const drag = (e: TouchEvent) => {
    if (from && !zoomed()) {
      // The first movement decides for the whole gesture.
      const t = e.touches[0]
      hold = !scrolls(e.target, Math.abs(t.clientX - from.clientX) > Math.abs(t.clientY - from.clientY))
      from = null
    }
    if (hold && e.cancelable && e.touches.length === 1) e.preventDefault()
  }

  settle()
  v?.addEventListener('resize', settle)
  v?.addEventListener('scroll', fit)
  window.addEventListener('scroll', slid)
  window.addEventListener('resize', settle)
  window.addEventListener('pageshow', settle)
  document.addEventListener('visibilitychange', shown)
  document.addEventListener('focusout', blur)
  document.addEventListener('touchstart', press, { passive: true })
  document.addEventListener('touchmove', drag, { passive: false })
  return () => {
    timers.forEach(clearTimeout)
    v?.removeEventListener('resize', settle)
    v?.removeEventListener('scroll', fit)
    window.removeEventListener('scroll', slid)
    window.removeEventListener('resize', settle)
    window.removeEventListener('pageshow', settle)
    document.removeEventListener('visibilitychange', shown)
    document.removeEventListener('focusout', blur)
    document.removeEventListener('touchstart', press)
    document.removeEventListener('touchmove', drag)
  }
}
