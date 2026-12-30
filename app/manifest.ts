import type { MetadataRoute } from 'next'
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/', name: 'KimKim', short_name: 'KimKim', description: 'Trợ lý riêng của San San', lang: 'vi', start_url: '/', scope: '/', display: 'standalone',
    background_color: '#f8e7a1', theme_color: '#f8e7a1',
    icons: [
      { src: '/icons/192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [{ name: 'Lịch và việc', url: '/today' }, { name: 'Trò chuyện tạm', url: '/tam' }],
  }
}
