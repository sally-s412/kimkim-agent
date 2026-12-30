import type { Metadata, Viewport } from 'next'
import { Be_Vietnam_Pro, Bricolage_Grotesque } from 'next/font/google'
import './globals.css'

const body = Be_Vietnam_Pro({ subsets: ['vietnamese', 'latin'], weight: ['400', '500', '600'], variable: '--font-body' })
const display = Bricolage_Grotesque({ subsets: ['vietnamese', 'latin'], variable: '--font-display' })

/** iPhone splash screens: [width, height, scale] */
const SPLASH = [[375, 667, 2], [375, 812, 3], [390, 844, 3], [393, 852, 3], [402, 874, 3], [414, 896, 2], [414, 896, 3], [420, 912, 3], [428, 926, 3], [430, 932, 3], [440, 956, 3]]

export const metadata: Metadata = {
  title: 'KimKim',
  description: 'Trợ lý riêng của San San',
  applicationName: 'KimKim',
  robots: { index: false, follow: false },
  icons: { icon: [{ url: '/favicon.ico?v=2', sizes: '48x48' }, { url: '/icons/kimkim-32.png?v=2', sizes: '32x32' }, { url: '/icons/kimkim-192.png?v=2', sizes: '192x192' }], apple: '/icons/kimkim-180.png?v=2' },
  appleWebApp: {
    capable: true, title: 'KimKim', statusBarStyle: 'black-translucent',
    startupImage: SPLASH.map(([w, h, s]) => ({ url: `/splash/${w}x${h}@${s}.png`, media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${s}) and (orientation: portrait)` })),
  },
  formatDetection: { telephone: false },
}
export const viewport: Viewport = {
  width: 'device-width', initialScale: 1, viewportFit: 'cover', interactiveWidget: 'resizes-content',
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#ffffff' }, { media: '(prefers-color-scheme: dark)', color: '#0d1b2e' }],
}
/** Sets the theme before the first paint, so dark mode never flashes white. */
const theme = `try{var t=localStorage.getItem('kim-theme');document.documentElement.dataset.theme=t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches)?'dark':'light'}catch(e){}`
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={`${body.variable} ${display.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: theme }} /></head>
      <body>{children}</body>
    </html>
  )
}
