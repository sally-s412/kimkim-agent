import type { MetadataRoute } from 'next'
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/', name: 'KimKim', short_name: 'KimKim', description: 'Trợ lý riêng của San San', lang: 'vi', start_url: '/', scope: '/', display: 'standalone',
    background_color: '#b5dbff', theme_color: '#b5dbff',
    icons: [
      { src: '/icons/kimkim-192.png?v=2', sizes: '192x192', type: 'image/png' },
      { src: '/icons/kimkim-512.png?v=2', sizes: '512x512', type: 'image/png' },
      { src: '/icons/kimkim-maskable-512.png?v=2', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [{ name: 'Lịch và việc', url: '/today' }, { name: 'Trò chuyện tạm', url: '/tam' }],
  }
}
