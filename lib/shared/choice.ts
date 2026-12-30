import { z } from 'zod'

/** What the owner picks in the chat box. Everything here changes what is really sent. */
export const EFFORTS = { low: 'Nhanh', medium: 'Cân bằng', high: 'Kỹ' } as const
export type Effort = keyof typeof EFFORTS
export const PLUGINS = {
  tasks: ['Lịch và việc', 'Ghi, xem, dời và xoá việc'],
  memory: ['Trí nhớ', 'Nhớ điều bạn kể, dùng khi liên quan'],
  email: ['Soạn email', 'Viết bản nháp để bạn tự gửi'],
  apps: ['Ứng dụng khác', 'Đọc KimPay, lịch, KimNotes, Bistro khi cần'],
} as const
export type Plugin = keyof typeof PLUGINS
export const STYLES = {
  natural: ['Tự nhiên', ''],
  short: ['Ngắn gọn', 'Người dùng chọn phong cách Ngắn gọn: trả lời trong một tới ba câu, bỏ mọi phần phụ, trừ khi họ yêu cầu danh sách hoặc mã.'],
  detailed: ['Chi tiết', 'Người dùng chọn phong cách Chi tiết: giải thích đầy đủ từng bước, có ví dụ, nêu lý do và lưu ý.'],
  formal: ['Trang trọng', 'Người dùng chọn phong cách Trang trọng: văn phong lịch sự, chuyên nghiệp, không đùa, xưng "tôi".'],
} as const
export type Style = keyof typeof STYLES

export const effortSchema = z.enum(['low', 'medium', 'high'])
export const styleSchema = z.enum(['natural', 'short', 'detailed', 'formal'])
export const pluginSchema = z.enum(['tasks', 'memory', 'email', 'apps'])
/** An empty model means Kim picks. */
export const modelSchema = z.string().max(120).regex(/^[\w./:~-]*$/)

export type ModelInfo = { id: string; name: string; maker: string; vision: boolean; levels: Effort[] }

/** "nvidia/nemotron-3-ultra-550b-a55b:free" reads as "Nemotron 3 Ultra 550b A55b" until the catalogue gives its real name. */
export const modelName = (id: string) =>
  (id.split('/').at(-1) ?? id).replace(/:free$/, '').replace(/-\d{6,8}$/, '').split('-').map((w) => (w === 'glm' ? 'GLM' : w.charAt(0).toUpperCase() + w.slice(1))).join(' ')
