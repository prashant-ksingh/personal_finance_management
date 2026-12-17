import { createContext, useContext, useMemo } from 'react'
import type { Entry } from './records'
import { taskRefs } from './tasks'

/** Every task of the board, also those hidden as private: T-5 stays T-5 when others are not shown. */
export const AllTasks = createContext<Entry[] | null>(null)

export function useTaskRefs(shown: Entry[]): Map<string, string> {
  const all = useContext(AllTasks) ?? shown
  return useMemo(() => taskRefs(all), [all])
}
