export type Team = "blue" | "red"
export type Role = "runner" | "sniper" | "shield" | "eon"
export type GameMode = "ai" | "pvp" | "tutorial" | "prologue"
export type GamePhase = "plan" | "play" | "rewind" | "final"
export type ArenaId = "standard" | "citadel" | "rift" | "prism" | "reactor"

export interface ArenaConfig {
  id: ArenaId
  name: string
  subtitle: string
  accent: string
  obstacles: Rect[]
  cores: ReadonlyArray<{ id: number; x: number; y: number }>
  portals?: { a: Point & { radius: number }; b: Point & { radius: number } }
  mirrors?: Array<[Point, Point]>
  reactorDoor?: Rect
  speedPanels?: Rect[]
}

export interface SimOptions {
  arenaId?: ArenaId
  blueOverclock?: boolean
}

export interface Point {
  x: number
  y: number
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface UnitPlan {
  role: Role
  path: Point[]
  angle: number
}

export interface SimUnitSnapshot {
  id: string
  team: Team
  role: Role
  x: number
  y: number
  angle: number
  moveAngle: number
  alive: boolean
  deployed: boolean
  moving: boolean
  carrying: boolean
  recoil: number
  charging: boolean
  chargeProg: number
  fired: boolean
  roundAdded: number
  deathTick: number
  firedTick: number
}

export interface SimCoreSnapshot {
  id: number
  x: number
  y: number
  carrierId: string | null
  deliveredBy: Team | null
}

export interface LaserSegment {
  x1: number
  y1: number
  x2: number
  y2: number
  bounce: number
}

export interface SimLaserSnapshot {
  segments: LaserSegment[]
  color: string
  alpha: number
}

export interface SimFrame {
  tick: number
  units: SimUnitSnapshot[]
  cores: SimCoreSnapshot[]
  lasers: SimLaserSnapshot[]
}

export type SimEventType = "charge" | "laser" | "ricochet" | "kill" | "ram" | "pickup" | "deliver" | "paradox" | "portal"

export interface SimEvent {
  tick: number
  type: SimEventType
  text: string
  x: number
  y: number
  color: string
  bounceCount?: number
}

export interface SavedUnitDiff {
  id: string
  team: Team
  role: Role
  roundAdded: number
  oldDeathTick: number
  oldDeathX: number
  oldDeathY: number
}

export interface KilledUnitDiff {
  id: string
  team: Team
  role: Role
  roundAdded: number
  deathTick: number
}

export type CoreOwner = "free" | "blue_held" | "red_held" | "blue_delivered" | "red_delivered"

export interface CoreChangeDiff {
  coreId: number
  from: CoreOwner
  to: CoreOwner
}

export interface TimelineDiff {
  savedUnits: SavedUnitDiff[]
  newlyKilledUnits: KilledUnitDiff[]
  coreChanges: CoreChangeDiff[]
  scoreDiff: {
    prevBlue: number
    prevRed: number
    newBlue: number
    newRed: number
    changed: boolean
  }
  hasChanges: boolean
}

export interface SimResult {
  frames: SimFrame[]
  events: SimEvent[]
  finalUnits: SimUnitSnapshot[]
  scores: {
    blue: number
    red: number
    blueAlive: number
    redAlive: number
  }
  stats: {
    paradoxCount: number
    ricochetKills: number
    ramKills: number
  }
  timelineDiff: TimelineDiff | null
}

export const W = 600
export const H = 600
export const TPS = 60
export const DURATION = 4.0
export const TOTAL_TICKS = TPS * DURATION // 240
export const DT = 1 / TPS

export const BASE_H = 90
export const UNIT_RADIUS = 17
export const CORE_RADIUS = 14
export const PICKUP_DIST = 30
export const SHIELD_HALF_LEN = 38
export const CHARGE_TICKS = 24
export const LASER_FLASH_TICKS = 11
export const MAX_BOUNCES = 4

export const SPEEDS: Record<Role, number> = {
  runner: 188,
  sniper: 126,
  shield: 126,
  eon: 112,
}

export const MAX_PATH_LEN: Record<Role, number> = {
  runner: SPEEDS.runner * 3.85,
  sniper: SPEEDS.sniper * 2.75,
  shield: SPEEDS.shield * 2.95,
  eon: SPEEDS.eon * 2.7,
}

export const OVERCLOCK_RUNNER_MULT = 1.15

export const OBSTACLES: Rect[] = [
  { x: 155, y: 188, w: 96, h: 24 },
  { x: 349, y: 388, w: 96, h: 24 },
]

export const INITIAL_CORES: ReadonlyArray<{ id: number; x: number; y: number }> = [
  { id: 0, x: 130, y: 300 },
  { id: 1, x: 300, y: 300 },
  { id: 2, x: 470, y: 300 },
]

export const ARENAS: Record<ArenaId, ArenaConfig> = {
  standard: {
    id: "standard",
    name: "Хроно-Сектор",
    subtitle: "Классика • 2 укрытия по диагонали",
    accent: "#00f0ff",
    obstacles: OBSTACLES,
    cores: INITIAL_CORES,
  },
  citadel: {
    id: "citadel",
    name: "Зеркальная Цитадель",
    subtitle: "Узкие центр-ворота • 4 укрытия и фланги",
    accent: "#a855f7",
    obstacles: [
      { x: 205, y: 288, w: 62, h: 24 },
      { x: 333, y: 288, w: 62, h: 24 },
      { x: 70, y: 192, w: 72, h: 22 },
      { x: 458, y: 386, w: 72, h: 22 },
    ],
    cores: [
      { id: 0, x: 115, y: 300 },
      { id: 1, x: 300, y: 300 },
      { id: 2, x: 485, y: 300 },
    ],
  },
  rift: {
    id: "rift",
    name: "Разлом",
    subtitle: "Связанные порталы • меняй линию атаки",
    accent: "#a855f7",
    obstacles: [
      { x: 238, y: 176, w: 34, h: 100 },
      { x: 328, y: 324, w: 34, h: 100 },
    ],
    cores: [
      { id: 0, x: 160, y: 260 },
      { id: 1, x: 440, y: 340 },
      { id: 2, x: 300, y: 300 },
    ],
    portals: {
      a: { x: 75, y: 220, radius: 24 },
      b: { x: 525, y: 380, radius: 24 },
    },
  },
  prism: {
    id: "prism", name: "Призма-01", subtitle: "4 зеркальные грани • лазеры до 4 рикошетов", accent: "#00f5a0",
    obstacles: [
      { x: 75, y: 220, w: 70, h: 18 }, { x: 455, y: 220, w: 70, h: 18 },
      { x: 75, y: 362, w: 70, h: 18 }, { x: 455, y: 362, w: 70, h: 18 },
      { x: 265, y: 210, w: 70, h: 18 }, { x: 265, y: 372, w: 70, h: 18 },
    ],
    cores: [{ id: 0, x: 150, y: 300 }, { id: 1, x: 300, y: 300 }, { id: 2, x: 450, y: 300 }],
    mirrors: [
      [{ x: 155, y: 160 }, { x: 235, y: 220 }],
      [{ x: 365, y: 220 }, { x: 445, y: 160 }],
      [{ x: 155, y: 440 }, { x: 235, y: 380 }],
      [{ x: 365, y: 380 }, { x: 445, y: 440 }],
    ],
  },
  reactor: {
    id: "reactor", name: "Хроно-Реактор", subtitle: "Дверь открывается на 1.50с • панели 1.6×", accent: "#fb923c",
    obstacles: [
      { x: 70, y: 188, w: 72, h: 20 },
      { x: 220, y: 282, w: 58, h: 36 },
      { x: 322, y: 282, w: 58, h: 36 },
      { x: 458, y: 392, w: 72, h: 20 },
    ],
    cores: [{ id: 0, x: 150, y: 300 }, { id: 1, x: 300, y: 300 }, { id: 2, x: 450, y: 300 }],
    reactorDoor: { x: 278, y: 282, w: 44, h: 36 },
    speedPanels: [{ x: 100, y: 250, w: 62, h: 100 }, { x: 438, y: 250, w: 62, h: 100 }],
  },
}
