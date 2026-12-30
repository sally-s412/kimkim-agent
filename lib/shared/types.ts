import type { UIMessage } from 'ai'
import type { Effort, Plugin, Style } from './choice'

export type Space = 'personal' | 'work'
export const SPACES: Record<Space, string> = { personal: 'Cá nhân', work: 'Công việc' }

export type Task = {
  id: string
  title: string
  /** YYYY-MM-DD, or '' when there is no date */
  date: string
  /** HH:MM, or '' when there is no time */
  time: string
  minutes: number
  high: boolean
  done: boolean
  doneAt?: number
  note?: string
}

export type MemoryKind =
  | 'profile'
  | 'preference'
  | 'work'
  | 'project'
  | 'person'
  | 'decision'
  | 'goal'
  | 'daily'
export const MEMORY_KINDS: Record<MemoryKind, string> = {
  profile: 'Về bạn',
  preference: 'Sở thích',
  work: 'Cách làm việc',
  project: 'Dự án',
  person: 'Mọi người',
  decision: 'Quyết định',
  goal: 'Mục tiêu',
  daily: 'Gần đây',
}
export type Memory = { id: string; kind: MemoryKind; text: string; at: number }

export type ChatInfo = {
  id: string
  title: string
  at: number
  pinned?: boolean
  archived?: boolean
  /** Still stored in the previous version's file; converted when opened. */
  legacy?: boolean
}

export type RunState = 'planned' | 'running' | 'waiting' | 'completed' | 'failed' | 'cancelled'
export const RUN_STATES: Record<RunState, string> = {
  planned: 'Đã lên kế hoạch',
  running: 'Đang làm',
  waiting: 'Chờ bạn duyệt',
  completed: 'Đã xong',
  failed: 'Không thành công',
  cancelled: 'Đã huỷ',
}

export type Approval = {
  id: string
  state: RunState
  at: number
  resolvedAt?: number
  chatId?: string
} & (
  | { kind: 'email'; to: string; subject: string; body: string }
  | { kind: 'remove-tasks'; taskIds: string[]; titles: string[] }
  | { kind: 'forget'; memoryIds: string[]; texts: string[] }
)

export type Activity = {
  id: string
  at: number
  title: string
  detail?: string
  state: RunState
  chatId?: string
}

export type Settings = {
  /** Kim may save and use memories */
  memory: boolean
  /** Read every reply aloud */
  readAloud: boolean
  /** Picked in the chat box; unset means Kim's own default. */
  model?: string
  effort?: Effort
  style?: Style
  off?: Plugin[]
}

export type Workspace = {
  v: 4
  tasks: Task[]
  memories: Memory[]
  chats: ChatInfo[]
  approvals: Approval[]
  activity: Activity[]
  settings: Settings
  importedAt?: number
}

export const emptyWorkspace = (): Workspace => ({
  v: 4,
  tasks: [],
  memories: [],
  chats: [],
  approvals: [],
  activity: [],
  settings: { memory: true, readAloud: false },
})

export type DocPart = { name: string; kind: string; text: string; truncated?: boolean }
export type KimMeta = {
  at?: number
  /** texts of the memories used for this reply */
  remembered?: string[]
  finish?: string
  /** the model that really answered */
  model?: string
  local?: boolean
}
export type KimMessage = UIMessage<KimMeta, { doc: DocPart }>
export type ChatDoc = { id: string; messages: KimMessage[]; stopped?: string[] }

export const uid = () => crypto.randomUUID()
