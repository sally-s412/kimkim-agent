import { clock } from '@/lib/shared/dates'
import type { Ai } from '@/lib/client/app'

/** Plain words for what went wrong, and the one thing that helps. */
export function trouble(kind: string | undefined, ai: Ai | null): { text: string; fix: 'retry' | 'connect' | 'settings' | 'none' } {
  switch (kind) {
    case 'quota':
      return { text: `Hết lượt miễn phí của hôm nay${ai?.quota?.ok && ai.quota.limit ? ` (${ai.quota.limit} lượt)` : ''}. Bạn có lượt mới lúc 7 giờ sáng ${clock() < '07:00' ? 'nay' : 'mai'}. Ghi việc và xem lịch vẫn dùng được.`, fix: 'retry' }
    case 'busy':
      return ai?.allowTraining === false
        ? { text: 'Mình đang để chế độ riêng tư nên chỉ dùng được rất ít mô hình, và chúng đang bận. Bạn thử lại sau ít phút, hoặc cho phép thêm mô hình trong cài đặt nhé.', fix: 'settings' }
        : { text: 'Các mô hình miễn phí đang đông, mình đã thử vài cái mà chưa được. Bạn đợi một chút rồi thử lại nhé.', fix: 'retry' }
    case 'connect':
      return { text: 'Bạn kết nối AI một lần là mình trò chuyện được nhé.', fix: 'connect' }
    case 'privacy':
      return { text: 'Lúc này không có mô hình miễn phí nào cam kết không giữ nội dung của bạn, nên mình tạm dừng để giữ riêng tư.', fix: 'settings' }
    case 'refused':
      return { text: 'Dịch vụ AI chưa nhận yêu cầu này. Bạn thử lại, hoặc chọn mô hình khác ở khung chat giúp mình nhé.', fix: 'retry' }
    case 'unverified':
      return { text: 'Mình chưa xác minh được là miễn phí nên tạm dừng, để bạn không mất tiền.', fix: 'retry' }
    case 'length':
      return { text: 'Nội dung này hơi dài so với sức mình. Bạn chia nhỏ ra hoặc mở cuộc trò chuyện mới giúp mình nhé.', fix: 'none' }
    default:
      return { text: 'Mất kết nối giữa chừng rồi. Tin nhắn của bạn vẫn còn đây, bạn thử lại nhé.', fix: 'retry' }
  }
}
