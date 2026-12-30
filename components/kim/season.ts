import { addDays } from '@/lib/shared/dates'
import type { Pose } from './Kim'

const TET = ['2027-02-06', '2028-01-26', '2029-02-13', '2030-02-03', '2031-01-23']
/** Kim dresses up for a few days a year. Any other day Kim is simply Kim. */
export function season(today: string): Pose | null {
  const md = today.slice(5)
  if (TET.some((t) => today >= addDays(t, -7) && today <= addDays(t, 5))) return 'tet'
  if (md >= '10-28' && md <= '10-31') return 'halloween'
  if (md >= '12-22' && md <= '12-26') return 'winter'
  return null
}
