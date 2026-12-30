/** Everything Kim can reach outside this app. Kim only ever reads; changes are made by the owner, in that app. */
export const APPS = {
  kimpay: { name: 'KimPay', url: 'https://kimpay.vercel.app', what: 'Chi tiêu, ngân sách, hoá đơn sắp tới' },
  calendar: { name: 'Lịch', url: 'https://calendar.google.com', what: 'Lịch Google, Outlook hoặc iCloud' },
  notes: { name: 'KimNotes', url: 'https://kimnotes.vercel.app', what: 'Tìm trong ghi chú của bạn' },
  bistro: { name: 'KimKim Bistro', url: 'https://kimkimbistro.vercel.app', what: 'Bữa ăn đã chọn và đồ trong bếp' },
} as const
export type AppId = keyof typeof APPS
/** These keep everything on the device, so there is nothing to connect to. */
export const LINKS = [
  { name: 'KimFilm', url: 'https://kimfilm.vercel.app', what: 'Ảnh chỉ nằm trên máy bạn, nên Kim chỉ mở giúp' },
  { name: 'KimKim Studio', url: 'https://kimkimstudio.vercel.app', what: 'Thu âm trên máy bạn, nên Kim chỉ mở giúp' },
]

export type AppStatus = {
  kimpay: { login: string } | null
  notes: { email: string } | null
  bistro: { at: number } | null
  calendar: { id: string; name: string }[]
}

export type CalEvent = { id: string; title: string; date: string; time: string; end: string; allDay: boolean; place?: string; calendar?: string }
export type Meal = { meal: 'sang' | 'trua' | 'toi'; name: string; minutes?: number; state: 'chosen' | 'suggested' | 'eaten' }
export const MEALS = { sang: 'Bữa sáng', trua: 'Bữa trưa', toi: 'Bữa tối' } as const
export const MEAL_STATE = { chosen: 'đã chọn', suggested: 'Bistro gợi ý', eaten: 'đã ăn' } as const

/** A tool that could not reach the app says why, in words Kim can pass on. */
export type Failed = { failed: string }
export type SpendOut = {
  from: string; to: string; spent: number; earned: number; search?: string
  categories: { name: string; amount: number }[]
  entries: { date: string; name: string; amount: number; kind: 'expense' | 'income' }[]
  budgets: { name: string; limit: number; spent: number; left: number }[]
  bills: { name: string; date: string; amount: number }[]
  balance?: number
}
export type LogOut = { url: string; line: string }
export type MealsOut = { date: string; meals: Meal[]; pantry?: string[] }
export type NotesOut = { query: string; found: { title: string; notebook: string; text: string; at: number }[]; partial?: boolean }
export type EventsOut = { from: string; to: string; events: CalEvent[]; unread?: string[] }

/** What the home screen shows beside the day's tasks. */
export type Glance = { events: CalEvent[]; meal?: Meal; spent?: number }

export const money = (n: number) => `${Math.round(n).toLocaleString('vi-VN')} ₫`
