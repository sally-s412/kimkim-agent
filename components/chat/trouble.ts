import { clock } from '@/lib/shared/dates'
import type { Ai } from '@/lib/client/app'

/** Plain words for what went wrong, and the one thing that helps. */
export function trouble(kind: string | undefined, ai: Ai | null): { text: string; fix: 'retry' | 'connect' | 'settings' | 'none' } {
  switch (kind) {
    case 'quota':
      return { text: `Hết lượt miễn phí của hôm nay${ai?.quota?.ok && ai.quota.limit ? ` (${ai.quota.limit} lượt)` : ''}. Có lại lúc 7 giờ sáng ${clock() < '07:00' ? 'nay' : 'mai'}. Ghi việc và xem lịch vẫn dùng được.`, fix: 'retry' }
    case 'busy':
      return { text: 'Các mô hình miễn phí đang đông. Đợi một chút rồi thử lại nhé.', fix: 'retry' }
    case 'connect':
      return { text: 'Kim cần được kết nối một lần trước khi trò chuyện.', fix: 'connect' }
    case 'privacy':
      return { text: 'Lúc này không có mô hình miễn phí nào cam kết không giữ nội dung của bạn, nên Kim dừng lại.', fix: 'settings' }
    case 'unverified':
      return { text: 'Kim chưa xác minh được là miễn phí nên đã dừng, để bạn không mất tiền.', fix: 'retry' }
    case 'length':
      return { text: 'Nội dung này dài quá sức Kim. Hãy chia nhỏ ra, hoặc mở cuộc trò chuyện mới.', fix: 'none' }
    default:
      return { text: 'Mất kết nối giữa chừng. Tin nhắn của bạn vẫn còn đây.', fix: 'retry' }
  }
}
