import { useState } from 'react'

/** Runs `show` when search opens another record, so a chosen tab or page cannot hide it. */
export function useFound(find: object | null, show: () => void) {
  const [seen, setSeen] = useState(find)
  if (find !== seen) {
    setSeen(find)
    show()
  }
}
