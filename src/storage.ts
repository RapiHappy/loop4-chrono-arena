import type { ArenaId } from "./types"

export interface SaveData {
  wins: number
  unlockedOverclock: boolean
  overclockEnabled: boolean
  selectedArena: ArenaId
}

const SAVE_KEY = "loop4_save_v1"

const DEFAULT_SAVE: SaveData = {
  wins: 0,
  unlockedOverclock: false,
  overclockEnabled: false,
  selectedArena: "standard",
}

export const saveState = signal<SaveData>({ ...DEFAULT_SAVE })

export function loadProgress(): SaveData {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (!raw) {
      saveState.value = { ...DEFAULT_SAVE }
      return saveState.value
    }
    const parsed = JSON.parse(raw) as Partial<SaveData>
    const arena: ArenaId = parsed.selectedArena === "citadel" || parsed.selectedArena === "rift" || parsed.selectedArena === "prism" || parsed.selectedArena === "reactor" ? parsed.selectedArena : "standard"
    const unlocked = !!parsed.unlockedOverclock || (typeof parsed.wins === "number" && parsed.wins >= 1)
    saveState.value = {
      wins: typeof parsed.wins === "number" && parsed.wins >= 0 ? Math.floor(parsed.wins) : 0,
      unlockedOverclock: unlocked,
      overclockEnabled: unlocked ? !!parsed.overclockEnabled : false,
      selectedArena: arena,
    }
  } catch {
    saveState.value = { ...DEFAULT_SAVE }
  }
  return saveState.value
}

function persist(next: SaveData): void {
  saveState.value = next
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(next))
  } catch {
    // Ignore storage write failure in restricted environments
  }
}

export function setSelectedArena(arena: ArenaId): void {
  const cur = saveState.peek()
  persist({ ...cur, selectedArena: arena })
}

export function toggleOverclock(): boolean {
  const cur = saveState.peek()
  if (!cur.unlockedOverclock) return false
  const nextEnabled = !cur.overclockEnabled
  persist({ ...cur, overclockEnabled: nextEnabled })
  return nextEnabled
}

export function recordAiWin(): boolean {
  const cur = saveState.peek()
  const wasUnlocked = cur.unlockedOverclock
  const next: SaveData = {
    ...cur,
    wins: cur.wins + 1,
    unlockedOverclock: true,
    overclockEnabled: !wasUnlocked ? true : cur.overclockEnabled,
  }
  persist(next)
  return !wasUnlocked
}
