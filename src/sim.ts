import {
  ARENAS,
  BASE_H,
  CHARGE_TICKS,
  DT,
  H,
  LASER_FLASH_TICKS,
  MAX_BOUNCES,
  MAX_PATH_LEN,
  OVERCLOCK_RUNNER_MULT,
  PICKUP_DIST,
  SHIELD_HALF_LEN,
  SPEEDS,
  TOTAL_TICKS,
  TPS,
  UNIT_RADIUS,
  W,
  type ArenaConfig,
  type ArenaId,
  type CoreChangeDiff,
  type CoreOwner,
  type GameMode,
  type KilledUnitDiff,
  type LaserSegment,
  type Point,
  type Rect,
  type Role,
  type SavedUnitDiff,
  type SimCoreSnapshot,
  type SimEvent,
  type SimFrame,
  type SimOptions,
  type SimResult,
  type SimUnitSnapshot,
  type Team,
  type TimelineDiff,
  type UnitPlan,
} from "./types"

export function getArena(arenaId: ArenaId = "standard"): ArenaConfig {
  return ARENAS[arenaId] ?? ARENAS.standard
}

export function getUnitSpeed(role: Role, team: Team = "blue", blueOverclock = false): number {
  const base = SPEEDS[role]
  return blueOverclock && team === "blue" && role === "runner" ? base * OVERCLOCK_RUNNER_MULT : base
}

export function getUnitMaxPathLen(role: Role, team: Team = "blue", blueOverclock = false): number {
  const base = MAX_PATH_LEN[role]
  return blueOverclock && team === "blue" && role === "runner" ? base * OVERCLOCK_RUNNER_MULT : base
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

export function dist(x1: number, y1: number, x2: number, y2: number): number {
  return Math.hypot(x2 - x1, y2 - y1)
}

export function pointInRect(x: number, y: number, r: Rect, pad = 0): boolean {
  return x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad
}

export function pushOutOfObstacles(x: number, y: number, pad = UNIT_RADIUS, arenaId: ArenaId = "standard"): Point {
  let nx = clamp(x, pad, W - pad)
  let ny = clamp(y, pad, H - pad)
  for (const r of getArena(arenaId).obstacles) {
    if (pointInRect(nx, ny, r, pad)) {
      const dl = Math.abs(nx - (r.x - pad))
      const dr = Math.abs(nx - (r.x + r.w + pad))
      const dt = Math.abs(ny - (r.y - pad))
      const db = Math.abs(ny - (r.y + r.h + pad))
      const m = Math.min(dl, dr, dt, db)
      if (m === dl) nx = r.x - pad
      else if (m === dr) nx = r.x + r.w + pad
      else if (m === dt) ny = r.y - pad
      else ny = r.y + r.h + pad
    }
  }
  return { x: nx, y: ny }
}

export function pathLength(pts: Point[]): number {
  let total = 0
  for (let i = 1; i < pts.length; i++) {
    total += dist(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y)
  }
  return total
}

export function samplePath(pts: Point[], travelDist: number): { x: number; y: number; finished: boolean; angle: number } {
  if (!pts || pts.length === 0) return { x: 300, y: 300, finished: true, angle: -Math.PI / 2 }
  if (pts.length === 1) return { x: pts[0].x, y: pts[0].y, finished: true, angle: -Math.PI / 2 }
  let rem = travelDist
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    const seg = dist(a.x, a.y, b.x, b.y)
    if (seg < 0.001) continue
    if (rem <= seg) {
      const t = rem / seg
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        finished: false,
        angle: Math.atan2(b.y - a.y, b.x - a.x),
      }
    }
    rem -= seg
  }
  const last = pts[pts.length - 1]
  const prev = pts[pts.length - 2]
  return {
    x: last.x,
    y: last.y,
    finished: true,
    angle: Math.atan2(last.y - prev.y, last.x - prev.x),
  }
}

export function trimPathToMax(pts: Point[], role: Role, team: Team = "blue", blueOverclock = false): Point[] {
  const maxL = getUnitMaxPathLen(role, team, blueOverclock)
  const out: Point[] = [pts[0]]
  let acc = 0
  for (let i = 1; i < pts.length; i++) {
    const seg = dist(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y)
    if (acc + seg >= maxL) {
      const rem = maxL - acc
      if (seg > 0.01 && rem > 1) {
        const t = rem / seg
        out.push({
          x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t,
          y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t,
        })
      }
      break
    }
    acc += seg
    out.push(pts[i])
  }
  return out
}

export function makeStraightPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  step = 14,
  arenaId: ArenaId = "standard",
): Point[] {
  const pts: Point[] = [{ x: x1, y: y1 }]
  const d = dist(x1, y1, x2, y2)
  const n = Math.max(2, Math.ceil(d / step))
  for (let i = 1; i <= n; i++) {
    const t = i / n
    pts.push(pushOutOfObstacles(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, UNIT_RADIUS + 2, arenaId))
  }
  return pts
}

function raySegmentHit(px: number, py: number, dx: number, dy: number, ax: number, ay: number, bx: number, by: number): { t: number; x: number; y: number } | null {
  const sx = bx - ax
  const sy = by - ay
  const denom = dx * sy - dy * sx
  if (Math.abs(denom) < 1e-7) return null
  const qpx = ax - px
  const qpy = ay - py
  const t = (qpx * sy - qpy * sx) / denom
  const u = (qpx * dy - qpy * dx) / denom
  if (t > 1.5 && u >= 0 && u <= 1) {
    return { t, x: px + dx * t, y: py + dy * t }
  }
  return null
}

function rayCircleHit(px: number, py: number, dx: number, dy: number, cx: number, cy: number, r: number): { t: number; x: number; y: number } | null {
  const fx = px - cx
  const fy = py - cy
  const b = 2 * (fx * dx + fy * dy)
  const c = fx * fx + fy * fy - r * r
  let disc = b * b - 4 * c
  if (disc < 0) return null
  disc = Math.sqrt(disc)
  const t1 = (-b - disc) / 2
  const t2 = (-b + disc) / 2
  const t = t1 > 1.5 ? t1 : t2 > 1.5 ? t2 : -1
  if (t > 1.5) return { t, x: px + dx * t, y: py + dy * t }
  return null
}

function getRectSegments(r: Rect): [number, number, number, number][] {
  return [
    [r.x, r.y, r.x + r.w, r.y],
    [r.x + r.w, r.y, r.x + r.w, r.y + r.h],
    [r.x + r.w, r.y + r.h, r.x, r.y + r.h],
    [r.x, r.y + r.h, r.x, r.y],
  ]
}

const WALL_CACHE: Record<string, [number, number, number, number][]> = {}

function getWallSegments(arenaId: ArenaId = "standard", tick = 0): [number, number, number, number][] {
  const arena = getArena(arenaId)
  const doorOpen = arenaId === "reactor" && tick >= Math.round(1.5 * TPS)
  const key = `${arenaId}:${doorOpen ? "open" : "closed"}`
  const cached = WALL_CACHE[key]
  if (cached) return cached
  const obstacles = !doorOpen && arena.reactorDoor
    ? [...arena.obstacles, arena.reactorDoor]
    : arena.obstacles
  const built: [number, number, number, number][] = [
    [0, 0, W, 0], [W, 0, W, H], [W, H, 0, H], [0, H, 0, 0],
    ...obstacles.flatMap(getRectSegments),
  ]
  WALL_CACHE[key] = built
  return built
}

export interface TraceLaserHit {
  unitId: string
  team: Team
  x: number
  y: number
  bounced: boolean
  bounceCount: number
}

export interface TraceLaserUnit {
  id: string
  team: Team
  role: Role
  alive: boolean
  deployed: boolean
  x: number
  y: number
  angle: number
}

export function traceLaser(
  ox: number,
  oy: number,
  angle: number,
  shooterId: string,
  activeUnits: TraceLaserUnit[],
  arenaId: ArenaId = "standard",
  tick = 0,
): { segments: LaserSegment[]; hits: TraceLaserHit[]; bounces: number; portalCount: number; portalPoints: Point[] } {
  const arena = getArena(arenaId)
  const wallSegs = getWallSegments(arenaId, tick)
  const portals = arena.portals
  const mirrors = arena.mirrors ?? []
  let px = ox
  let py = oy
  let dx = Math.cos(angle)
  let dy = Math.sin(angle)
  const segments: LaserSegment[] = []
  const hits: TraceLaserHit[] = []
  let bounces = 0
  let portalCount = 0
  const portalPoints: Point[] = []

  for (let step = 0; step <= MAX_BOUNCES + 2; step++) {
    let bestWallT = Infinity
    let bestWallHit: { t: number; x: number; y: number } | null = null
    let bestShieldT = Infinity
    let bestShield: { hit: { t: number; x: number; y: number }; unit: TraceLaserUnit } | null = null
    let bestPortalT = Infinity
    let bestPortal: { hit: { t: number; x: number; y: number }; exit: Point & { radius: number } } | null = null
    let bestMirrorT = Infinity
    let bestMirror: { hit: { t: number; x: number; y: number }; segment: [Point, Point] } | null = null

    for (const s of wallSegs) {
      const h = raySegmentHit(px, py, dx, dy, s[0], s[1], s[2], s[3])
      if (h && h.t < bestWallT) {
        bestWallT = h.t
        bestWallHit = h
      }
    }

    for (const u of activeUnits) {
      if (!u.alive || u.role !== "shield" || !u.deployed) continue
      const cx = Math.cos(u.angle) * SHIELD_HALF_LEN
      const cy = Math.sin(u.angle) * SHIELD_HALF_LEN
      const h = raySegmentHit(px, py, dx, dy, u.x - cx, u.y - cy, u.x + cx, u.y + cy)
      if (h && h.t < bestShieldT) {
        bestShieldT = h.t
        bestShield = { hit: h, unit: u }
      }
    }

    if (portals) {
      for (const [entry, exit] of [[portals.a, portals.b], [portals.b, portals.a]] as const) {
        const h = rayCircleHit(px, py, dx, dy, entry.x, entry.y, entry.radius)
        if (h && h.t < bestPortalT) {
          bestPortalT = h.t
          bestPortal = { hit: h, exit }
        }
      }
    }

    for (const segment of mirrors) {
      const h = raySegmentHit(px, py, dx, dy, segment[0].x, segment[0].y, segment[1].x, segment[1].y)
      if (h && h.t < bestMirrorT) { bestMirrorT = h.t; bestMirror = { hit: h, segment } }
    }
    const stopT = Math.min(bestWallT, bestShieldT, bestPortalT, bestMirrorT)
    const endPt =
      bestShield && bestShieldT <= bestWallT && bestShieldT <= bestPortalT && bestShieldT <= bestMirrorT
        ? bestShield.hit
        : bestPortal && bestPortalT < bestWallT && bestPortalT < bestShieldT && bestPortalT < bestMirrorT
          ? bestPortal.hit
          : bestMirror && bestMirrorT < bestWallT && bestMirrorT < bestShieldT && bestMirrorT < bestPortalT
            ? bestMirror.hit
            : bestWallHit ?? { x: px + dx * 900, y: py + dy * 900 }

    for (const u of activeUnits) {
      if (!u.alive) continue
      if (step === 0 && u.id === shooterId) continue
      if (bestShield && bestShieldT < bestWallT && u.id === bestShield.unit.id) continue
      const uh = rayCircleHit(px, py, dx, dy, u.x, u.y, UNIT_RADIUS + 2)
      if (uh && uh.t < stopT) {
        hits.push({ unitId: u.id, team: u.team, x: uh.x, y: uh.y, bounced: bounces > 0, bounceCount: bounces })
      }
    }

    segments.push({ x1: px, y1: py, x2: endPt.x, y2: endPt.y, bounce: bounces })

    if (bestMirror && bestMirrorT === stopT && bounces < MAX_BOUNCES) {
      bounces++
      const sx = bestMirror.segment[1].x - bestMirror.segment[0].x
      const sy = bestMirror.segment[1].y - bestMirror.segment[0].y
      let nx = -sy, ny = sx
      const nLen = Math.hypot(nx, ny) || 1
      nx /= nLen; ny /= nLen
      const dot = dx * nx + dy * ny
      dx -= 2 * dot * nx; dy -= 2 * dot * ny
      const dLen = Math.hypot(dx, dy) || 1
      dx /= dLen; dy /= dLen
      px = endPt.x + dx * 2; py = endPt.y + dy * 2
      continue
    }

    if (bestPortal && bestPortalT === stopT && portalCount < 2) {
      portalCount++
      portalPoints.push(bestPortal.hit)
      px = bestPortal.exit.x + dx * (bestPortal.exit.radius + 3)
      py = bestPortal.exit.y + dy * (bestPortal.exit.radius + 3)
      continue
    }

    if (bestShield && bestShieldT === stopT && bounces < MAX_BOUNCES) {
      bounces++
      const sx = Math.cos(bestShield.unit.angle)
      const sy = Math.sin(bestShield.unit.angle)
      let nx = -sy
      let ny = sx
      if (dx * nx + dy * ny > 0) {
        nx = -nx
        ny = -ny
      }
      const dot = dx * nx + dy * ny
      dx = dx - 2 * dot * nx
      dy = dy - 2 * dot * ny
      const len = Math.hypot(dx, dy) || 1
      dx /= len
      dy /= len
      px = endPt.x + dx * 2
      py = endPt.y + dy * 2
    } else {
      break
    }
  }

  return { segments, hits, bounces, portalCount, portalPoints }
}

interface InternalUnit extends SimUnitSnapshot {
  path: Point[]
  finishedMove: boolean
  arrivedTick: number
  carryingCoreId: number
  portalOffsetX: number
  portalOffsetY: number
  portalExitId: "a" | "b" | null
  portalCooldownUntil: number
  pathDistance: number
  chargeTicksAccum: number
}

function getCoreOwner(core: SimCoreSnapshot, unitList: SimUnitSnapshot[]): CoreOwner {
  if (core.deliveredBy === "blue") return "blue_delivered"
  if (core.deliveredBy === "red") return "red_delivered"
  if (core.carrierId) {
    const carrier = unitList.find((u) => u.id === core.carrierId)
    if (carrier && carrier.alive) {
      return carrier.team === "blue" ? "blue_held" : "red_held"
    }
  }
  return "free"
}

function computeTimelineDiff(
  prevSim: SimResult | null,
  finalUnits: SimUnitSnapshot[],
  finalCores: SimCoreSnapshot[],
  blueScore: number,
  redScore: number,
): TimelineDiff | null {
  if (!prevSim) return null
  const savedUnits: SavedUnitDiff[] = []
  const newlyKilledUnits: KilledUnitDiff[] = []
  const prevUnitMap: Record<string, SimUnitSnapshot> = {}
  for (const pu of prevSim.finalUnits) prevUnitMap[pu.id] = pu

  for (const u of finalUnits) {
    const prev = prevUnitMap[u.id]
    if (!prev) continue
    if (!prev.alive && u.alive) {
      savedUnits.push({
        id: u.id,
        team: u.team,
        role: u.role,
        roundAdded: u.roundAdded,
        oldDeathTick: prev.deathTick,
        oldDeathX: prev.x,
        oldDeathY: prev.y,
      })
    } else if (prev.alive && !u.alive) {
      newlyKilledUnits.push({
        id: u.id,
        team: u.team,
        role: u.role,
        roundAdded: u.roundAdded,
        deathTick: u.deathTick,
      })
    }
  }

  const prevFinalCores = prevSim.frames[prevSim.frames.length - 1].cores
  const coreChanges: CoreChangeDiff[] = []
  for (const c of finalCores) {
    const pc = prevFinalCores.find((x) => x.id === c.id)
    const from: CoreOwner = pc ? getCoreOwner(pc, prevSim.finalUnits) : "free"
    const to = getCoreOwner(c, finalUnits)
    if (from !== to) {
      coreChanges.push({ coreId: c.id, from, to })
    }
  }

  const scoreDiff = {
    prevBlue: prevSim.scores.blue,
    prevRed: prevSim.scores.red,
    newBlue: blueScore,
    newRed: redScore,
    changed: prevSim.scores.blue !== blueScore || prevSim.scores.red !== redScore,
  }

  const hasChanges = savedUnits.length > 0 || newlyKilledUnits.length > 0 || coreChanges.length > 0 || scoreDiff.changed
  return { savedUnits, newlyKilledUnits, coreChanges, scoreDiff, hasChanges }
}

export function runSimulation(
  bluePlans: UnitPlan[],
  redPlans: UnitPlan[],
  prevSim: SimResult | null = null,
  options: SimOptions = {},
): SimResult {
  const arenaId: ArenaId = options.arenaId ?? "standard"
  const blueOverclock = !!options.blueOverclock
  const arena = getArena(arenaId)
  const plans = [
    ...bluePlans.map((p, idx) => ({ ...p, team: "blue" as Team, id: `b${idx}`, idx })),
    ...redPlans.map((p, idx) => ({ ...p, team: "red" as Team, id: `r${idx}`, idx })),
  ]

  const units: InternalUnit[] = plans.map((p) => ({
    id: p.id,
    team: p.team,
    role: p.role,
    path: p.path,
    angle: p.angle,
    roundAdded: p.idx + 1,
    x: p.path[0].x,
    y: p.path[0].y,
    moveAngle: p.team === "blue" ? -Math.PI / 2 : Math.PI / 2,
    alive: true,
    deathTick: -1,
    finishedMove: false,
    arrivedTick: -1,
    deployed: false,
    fired: false,
    firedTick: -1,
    charging: false,
    chargeProg: 0,
    moving: true,
    carrying: false,
    recoil: 0,
    carryingCoreId: -1,
    portalOffsetX: 0,
    portalOffsetY: 0,
    portalExitId: null,
    portalCooldownUntil: 0,
    pathDistance: 0,
    chargeTicksAccum: 0,
  }))

  const cores: SimCoreSnapshot[] = arena.cores.map((c) => ({
    id: c.id,
    x: c.x,
    y: c.y,
    carrierId: null,
    deliveredBy: null,
  }))

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  const activeLasers: Array<{ segments: LaserSegment[]; color: string; life: number; maxLife: number }> = []

  let paradoxCount = 0
  let ricochetKills = 0
  let ramKills = 0

  const prevUnitMap: Record<string, SimUnitSnapshot> = {}
  if (prevSim) {
    for (const u of prevSim.finalUnits) prevUnitMap[u.id] = u
  }

  const addEvent = (tick: number, type: SimEvent["type"], text: string, x: number, y: number, color: string, bounceCount?: number) => {
    events.push({ tick, type, text, x, y, color, bounceCount })
  }

  for (let tick = 0; tick <= TOTAL_TICKS; tick++) {
    // 1. Move units along planned paths
    for (const u of units) {
      if (!u.alive) continue
      const speed = getUnitSpeed(u.role, u.team, blueOverclock)
      const predicted = samplePath(u.path, u.pathDistance + speed * DT)
      const predictedX = predicted.x + u.portalOffsetX, predictedY = predicted.y + u.portalOffsetY
      const chronoUnits = units.filter((e) => e.alive && e.role === "eon" && e.deployed)
      const inChrono = chronoUnits.some((e) => dist(predictedX, predictedY, e.x, e.y) <= 88)
      const inSpeedPanel = (arena.speedPanels ?? []).some((panel) => pointInRect(predictedX, predictedY, panel))
      const movementScale = (inChrono ? 0.45 : 1) * (inSpeedPanel ? 1.6 : 1)
      u.pathDistance += speed * DT * movementScale
      let sample = samplePath(u.path, u.pathDistance)
      if (arena.reactorDoor && tick < Math.round(1.5 * TPS) && pointInRect(sample.x, sample.y, arena.reactorDoor, UNIT_RADIUS)) {
        u.pathDistance -= speed * DT * movementScale
        sample = samplePath(u.path, u.pathDistance)
      }
      let px = sample.x + u.portalOffsetX
      let py = sample.y + u.portalOffsetY
      const portals = arena.portals
      if (portals && u.portalExitId) {
        const exit = u.portalExitId === "a" ? portals.a : portals.b
        if (tick >= u.portalCooldownUntil && dist(px, py, exit.x, exit.y) > exit.radius + 10) u.portalExitId = null
      }
      if (portals && !u.portalExitId) {
        if (dist(px, py, portals.a.x, portals.a.y) <= portals.a.radius) {
          u.portalOffsetX += portals.b.x - portals.a.x
          u.portalOffsetY += portals.b.y - portals.a.y
          px += portals.b.x - portals.a.x
          py += portals.b.y - portals.a.y
          u.portalExitId = "b"
          u.portalCooldownUntil = tick + Math.round(0.5 * TPS)
          addEvent(tick, "portal", "🌀 ТЕЛЕПОРТАЦИЯ!", portals.a.x, portals.a.y, "#a855f7")
        } else if (dist(px, py, portals.b.x, portals.b.y) <= portals.b.radius) {
          u.portalOffsetX += portals.a.x - portals.b.x
          u.portalOffsetY += portals.a.y - portals.b.y
          px += portals.a.x - portals.b.x
          py += portals.a.y - portals.b.y
          u.portalExitId = "a"
          u.portalCooldownUntil = tick + Math.round(0.5 * TPS)
          addEvent(tick, "portal", "🌀 ТЕЛЕПОРТАЦИЯ!", portals.b.x, portals.b.y, "#a855f7")
        }
      }
      u.x = clamp(px, UNIT_RADIUS, W - UNIT_RADIUS)
      u.y = clamp(py, UNIT_RADIUS, H - UNIT_RADIUS)
      u.moving = !sample.finished
      if (!sample.finished) u.moveAngle = sample.angle
      if (sample.finished && !u.finishedMove) {
        u.finishedMove = true
        u.arrivedTick = tick
        if (u.role === "shield" || u.role === "eon") {
          u.deployed = true
        }
      }
      if (u.role === "sniper" && u.finishedMove && !u.fired) {
        const chronoSlow = units.some((e) => e.alive && e.role === "eon" && e.deployed && dist(u.x, u.y, e.x, e.y) <= 88)
        if (tick > u.arrivedTick) u.chargeTicksAccum += chronoSlow ? 0.5 : 1
        u.charging = true
        u.chargeProg = clamp(u.chargeTicksAccum / CHARGE_TICKS, 0, 1)
        if (u.chargeTicksAccum < 1.01 && tick > u.arrivedTick) {
          addEvent(tick, "charge", "", u.x, u.y, u.team === "blue" ? "#00f0ff" : "#ff2e63")
        }
      }
    }

    // 2. Runner ramming collisions (Runner > Sniper & Shield; Runner vs Runner = mutual KO)
    for (let i = 0; i < units.length; i++) {
      const a = units[i]
      if (!a.alive) continue
      for (let j = i + 1; j < units.length; j++) {
        const b = units[j]
        if (!b.alive || a.team === b.team) continue
        if (dist(a.x, a.y, b.x, b.y) <= UNIT_RADIUS * 1.65) {
          const aRun = a.role === "runner"
          const bRun = b.role === "runner"
          if (aRun && !bRun) {
            b.alive = false
            b.deathTick = tick
            ramKills++
            addEvent(tick, "ram", "★ ТАРАН!", b.x, b.y, "#ffd166")
            if (prevUnitMap[b.id] && prevUnitMap[b.id].fired && !b.fired) {
              paradoxCount++
              addEvent(tick, "paradox", "⚡ ПАРАДОКС: ВЫСТРЕЛ СОРВАН!", b.x, b.y - 24, "#a855f7")
            }
          } else if (bRun && !aRun) {
            a.alive = false
            a.deathTick = tick
            ramKills++
            addEvent(tick, "ram", "★ ТАРАН!", a.x, a.y, "#ffd166")
            if (prevUnitMap[a.id] && prevUnitMap[a.id].fired && !a.fired) {
              paradoxCount++
              addEvent(tick, "paradox", "⚡ ПАРАДОКС: ВЫСТРЕЛ СОРВАН!", a.x, a.y - 24, "#a855f7")
            }
            break
          } else if (aRun && bRun) {
            a.alive = false
            a.deathTick = tick
            b.alive = false
            b.deathTick = tick
            ramKills++
            addEvent(tick, "ram", "💥 СТОЛКНОВЕНИЕ!", (a.x + b.x) / 2, (a.y + b.y) / 2, "#ffd166")
            break
          }
        }
      }
    }

    // 3. Sniper firing + friendly fire + shield ricochets
    const firingSnipers = units.filter(
      (u) => u.alive && u.role === "sniper" && u.finishedMove && !u.fired && u.chargeTicksAccum >= CHARGE_TICKS,
    )
    const victimsThisTick: Array<TraceLaserHit & { shooterTeam: Team }> = []
    for (const s of firingSnipers) {
      s.fired = true
      s.firedTick = tick
      s.charging = false
      const trace = traceLaser(s.x, s.y, s.angle, s.id, units, arenaId, tick)
      activeLasers.push({
        segments: trace.segments,
        color: s.team === "blue" ? "#00f0ff" : "#ff2e63",
        life: LASER_FLASH_TICKS,
        maxLife: LASER_FLASH_TICKS,
      })
      addEvent(tick, "laser", "", s.x, s.y, s.team === "blue" ? "#00f0ff" : "#ff2e63")
      if (trace.bounces > 0) {
        const bouncePt = trace.segments[0]
        addEvent(tick, "ricochet", `✦ РИКОШЕТ ×${trace.bounces}!`, bouncePt.x2, bouncePt.y2, "#2ee59d", trace.bounces)
      }
      if (trace.portalCount > 0) {
        const portalPt = trace.portalPoints[0]
        addEvent(tick, "portal", `🌀 ЛАЗЕР ЧЕРЕЗ ПОРТАЛ ×${trace.portalCount}!`, portalPt.x, portalPt.y, "#a855f7")
      }
      for (const h of trace.hits) {
        victimsThisTick.push({ ...h, shooterTeam: s.team })
      }
    }

    for (const v of victimsThisTick) {
      const target = units.find((u) => u.id === v.unitId)
      if (target && target.alive) {
        target.alive = false
        target.deathTick = tick
        if (v.bounced) ricochetKills++
        if (v.shooterTeam === target.team) {
          addEvent(tick, "kill", "☠ ОГОНЬ ПО СВОИМ!", target.x, target.y, "#ff8c42")
        } else if (v.bounced) {
          addEvent(tick, "kill", "✦ РИКОШЕТ-КИЛЛ!", target.x, target.y, "#2ee59d")
        } else {
          addEvent(tick, "kill", "💥 СБИТ!", target.x, target.y, "#ff2e63")
        }
        if (prevUnitMap[target.id] && prevUnitMap[target.id].fired && !target.fired) {
          paradoxCount++
          addEvent(tick, "paradox", "⚡ ПАРАДОКС: ВЫСТРЕЛ СОРВАН!", target.x, target.y - 24, "#a855f7")
        }
      }
    }

    // 4. Core carrier drop & delivery
    for (const c of cores) {
      if (c.carrierId) {
        const carrier = units.find((u) => u.id === c.carrierId)
        if (!carrier || !carrier.alive) {
          c.carrierId = null
          if (carrier) carrier.carryingCoreId = -1
        } else {
          c.x = carrier.x
          c.y = carrier.y
          if (carrier.team === "blue" && carrier.y >= H - BASE_H) {
            c.deliveredBy = "blue"
            c.carrierId = null
            carrier.carryingCoreId = -1
            addEvent(tick, "deliver", "+2 ДОСТАВЛЕНО!", carrier.x, H - BASE_H + 20, "#00f0ff")
          } else if (carrier.team === "red" && carrier.y <= BASE_H) {
            c.deliveredBy = "red"
            c.carrierId = null
            carrier.carryingCoreId = -1
            addEvent(tick, "deliver", "+2 ДОСТАВЛЕНО!", carrier.x, BASE_H - 18, "#ff2e63")
          }
        }
      }
    }

    // 5. Core pickup (closest eligible Runner within PICKUP_DIST)
    for (const c of cores) {
      if (c.carrierId || c.deliveredBy) continue
      let bestRunner: InternalUnit | null = null
      let bestDist = Infinity
      for (const u of units) {
        if (!u.alive || u.role !== "runner" || u.carryingCoreId !== -1) continue
        const d = dist(u.x, u.y, c.x, c.y)
        if (d <= PICKUP_DIST && d < bestDist) {
          bestDist = d
          bestRunner = u
        }
      }
      if (bestRunner) {
        c.carrierId = bestRunner.id
        bestRunner.carryingCoreId = c.id
        c.x = bestRunner.x
        c.y = bestRunner.y
        addEvent(tick, "pickup", "+1 ЯДРО!", bestRunner.x, bestRunner.y - 16, "#ffd166")
      }
    }

    // 6. Paradox check: saved unit survived past previous death tick
    if (prevSim) {
      for (const u of units) {
        const prev = prevUnitMap[u.id]
        const triggerTick = prev && prev.deathTick >= 0 ? Math.min(TOTAL_TICKS, prev.deathTick + 12) : -1
        if (prev && !prev.alive && triggerTick >= 0 && tick === triggerTick && u.alive) {
          paradoxCount++
          addEvent(tick, "paradox", "⚡ ПАРАДОКС: КЛОН СПАСЁН!", u.x, u.y - 24, "#a855f7")
        }
      }
    }

    // Decay active lasers
    for (let i = activeLasers.length - 1; i >= 0; i--) {
      activeLasers[i].life--
      if (activeLasers[i].life <= 0) activeLasers.splice(i, 1)
    }

    frames.push({
      tick,
      units: units.map((u) => ({
        id: u.id,
        team: u.team,
        role: u.role,
        x: u.x,
        y: u.y,
        angle: u.angle,
        moveAngle: u.moveAngle,
        alive: u.alive,
        deployed: u.deployed,
        moving: !u.finishedMove && u.path.length > 1,
        carrying: u.carryingCoreId !== -1,
        recoil: u.fired && u.firedTick >= 0 && tick - u.firedTick < 8 ? 1 - (tick - u.firedTick) / 8 : 0,
        charging: u.charging,
        chargeProg: u.chargeProg,
        fired: u.fired,
        roundAdded: u.roundAdded,
        deathTick: u.deathTick,
        firedTick: u.firedTick,
      })),
      cores: cores.map((c) => ({ id: c.id, x: c.x, y: c.y, carrierId: c.carrierId, deliveredBy: c.deliveredBy })),
      lasers: activeLasers.map((l) => ({ segments: l.segments, color: l.color, alpha: l.life / l.maxLife })),
    })
  }

  let blueScore = 0
  let redScore = 0
  for (const c of cores) {
    if (c.deliveredBy === "blue") blueScore += 2
    else if (c.deliveredBy === "red") redScore += 2
    else if (c.carrierId) {
      const carrier = units.find((u) => u.id === c.carrierId)
      if (carrier && carrier.alive) {
        if (carrier.team === "blue") blueScore += 1
        else redScore += 1
      }
    }
  }

  const finalUnits: SimUnitSnapshot[] = units.map((u) => ({
    id: u.id,
    team: u.team,
    role: u.role,
    x: u.x,
    y: u.y,
    angle: u.angle,
    moveAngle: u.moveAngle,
    alive: u.alive,
    deployed: u.deployed,
    moving: false,
    carrying: u.carryingCoreId !== -1,
    recoil: 0,
    charging: u.charging,
    chargeProg: u.chargeProg,
    fired: u.fired,
    roundAdded: u.roundAdded,
    deathTick: u.deathTick,
    firedTick: u.firedTick,
  }))

  const blueAlive = finalUnits.filter((u) => u.team === "blue" && u.alive).length
  const redAlive = finalUnits.filter((u) => u.team === "red" && u.alive).length
  const timelineDiff = computeTimelineDiff(prevSim, finalUnits, cores, blueScore, redScore)

  return {
    frames,
    events,
    finalUnits,
    scores: { blue: blueScore, red: redScore, blueAlive, redAlive },
    stats: { paradoxCount, ricochetKills, ramKills },
    timelineDiff,
  }
}

export function formatDiffSummary(
  diff: TimelineDiff | null,
  mode: GameMode,
): { title: string; details: string; hasChanges: boolean } | null {
  if (!diff) return null
  const roleNames: Record<Role, string> = { runner: "Бегун", sniper: "Снайпер", shield: "Щит", eon: "Эон" }
  const teamName = (t: Team) => (mode === "pvp" ? (t === "blue" ? "Синий" : "Красный") : t === "blue" ? "Твой" : "Враг.")
  const sd = diff.scoreDiff
  const title = diff.hasChanges
    ? sd.changed
      ? `⚡ ПРОШЛОЕ ПЕРЕПИСАНО: БЫЛО ${sd.prevBlue}:${sd.prevRed} → СТАЛО ${sd.newBlue}:${sd.newRed}`
      : `⚡ ХРОНОЛОГИЯ ИЗМЕНЕНА (счёт ${sd.newBlue}:${sd.newRed})`
    : `БЫЛО ${sd.prevBlue}:${sd.prevRed} → СТАЛО ${sd.newBlue}:${sd.newRed} (без изменений)`

  const details: string[] = []
  for (const s of diff.savedUnits) {
    details.push(`🛡 ${teamName(s.team)} ${roleNames[s.role]} #${s.roundAdded} выжил`)
  }
  for (const k of diff.newlyKilledUnits) {
    details.push(`💥 ${teamName(k.team)} ${roleNames[k.role]} #${k.roundAdded} погиб`)
  }
  for (const cc of diff.coreChanges) {
    if (cc.to === "blue_delivered") details.push(mode === "pvp" ? "💎 Ядро → база Синих (+2)" : "💎 Ядро доставлено (+2)")
    else if (cc.to === "red_delivered") details.push(mode === "pvp" ? "💎 Ядро → база Красных (+2)" : "💎 Враг доставил ядро (+2)")
    else if (cc.to === "blue_held") details.push(mode === "pvp" ? "💎 Ядро у Синих (+1)" : "💎 Ядро захвачено (+1)")
    else if (cc.to === "red_held") details.push(mode === "pvp" ? "💎 Ядро у Красных (+1)" : "💎 Ядро у врага (+1)")
    else if (cc.to === "free") details.push("💎 Ядро выбито")
  }
  return { title, details: details.slice(0, 3).join(" • "), hasChanges: diff.hasChanges }
}

// Phase 2: Honest Smart Adaptive AI (never peeks at current-round hidden Blue move)
function segIntersectsRect(x1: number, y1: number, x2: number, y2: number, r: Rect, pad = UNIT_RADIUS + 3): boolean {
  const rx1 = r.x - pad
  const ry1 = r.y - pad
  const rx2 = r.x + r.w + pad
  const ry2 = r.y + r.h + pad
  const steps = Math.max(4, Math.ceil(dist(x1, y1, x2, y2) / 14))
  for (let i = 1; i < steps; i++) {
    const t = i / steps
    const px = x1 + (x2 - x1) * t
    const py = y1 + (y2 - y1) * t
    if (px >= rx1 && px <= rx2 && py >= ry1 && py <= ry2) return true
  }
  return false
}

export function makeSmartPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  arenaId: ArenaId = "standard",
): Point[] {
  const pad = UNIT_RADIUS + 6
  for (const r of getArena(arenaId).obstacles) {
    if (segIntersectsRect(x1, y1, x2, y2, r, UNIT_RADIUS + 2)) {
      const leftX = clamp(r.x - pad, 26, W - 26)
      const rightX = clamp(r.x + r.w + pad, 26, W - 26)
      const midY = r.y + r.h / 2
      const leftCost = dist(x1, y1, leftX, midY) + dist(leftX, midY, x2, y2)
      const rightCost = dist(x1, y1, rightX, midY) + dist(rightX, midY, x2, y2)
      const wx = leftCost <= rightCost ? leftX : rightX
      const p1 = makeStraightPath(x1, y1, wx, midY, 14, arenaId)
      const p2 = makeStraightPath(wx, midY, x2, y2, 14, arenaId)
      return [...p1, ...p2.slice(1)]
    }
  }
  return makeStraightPath(x1, y1, x2, y2, 14, arenaId)
}

function hasClearShot(
  ox: number,
  oy: number,
  tx: number,
  ty: number,
  ownRedUnits: SimUnitSnapshot[] = [],
  arenaId: ArenaId = "standard",
): boolean {
  const ang = Math.atan2(ty - oy, tx - ox)
  const targetDist = dist(ox, oy, tx, ty)
  const dx = Math.cos(ang)
  const dy = Math.sin(ang)
  for (const s of getWallSegments(arenaId)) {
    const h = raySegmentHit(ox, oy, dx, dy, s[0], s[1], s[2], s[3])
    if (h && h.t < targetDist - 8) return false
  }
  for (const u of ownRedUnits) {
    if (!u.alive) continue
    const uh = rayCircleHit(ox, oy, dx, dy, u.x, u.y, UNIT_RADIUS + 4)
    if (uh && uh.t < targetDist + 60) return false
  }
  return true
}

export function generateSmartAIMove(
  round: number,
  bluePlans: UnitPlan[],
  redPlans: UnitPlan[],
  prevSim: SimResult | null,
  options: SimOptions = {},
): UnitPlan {
  const arenaId: ArenaId = options.arenaId ?? "standard"
  const arena = getArena(arenaId)
  // Strictly slice past known Blue moves (never read current round's player move!)
  const knownBluePlans = bluePlans.slice(0, Math.max(0, round - 1))

  if (round === 1 || !prevSim) {
    const openings: UnitPlan[] = []
    for (const c of arena.cores) {
      const sx = clamp(c.x + (Math.random() - 0.5) * 40, 60, W - 60)
      const p1 = makeSmartPath(sx, 50, c.x, c.y, arenaId)
      const p2 = makeSmartPath(c.x, c.y, sx, 62, arenaId)
      openings.push({ role: "runner", path: trimPathToMax([...p1, ...p2.slice(1)], "runner"), angle: Math.PI / 2 })
    }
    for (const sx of [190, 300, 410]) {
      const path = trimPathToMax(makeSmartPath(sx, 50, sx, 140, arenaId), "sniper")
      const end = path[path.length - 1]
      if (hasClearShot(end.x, end.y, 300, 340, [], arenaId)) {
        openings.push({ role: "sniper", path, angle: Math.atan2(340 - end.y, 300 - end.x) })
      }
    }
    return openings[Math.floor(Math.random() * openings.length)]
  }

  const candidates: UnitPlan[] = []
  const lastFrame = prevSim.frames[prevSim.frames.length - 1]
  const blueCarriers = lastFrame.cores.filter(
    (c) => (c.carrierId && c.carrierId.startsWith("b")) || c.deliveredBy === "blue",
  )
  const freeCores = lastFrame.cores.filter((c) => !c.carrierId && !c.deliveredBy)
  const blueSnipers = prevSim.finalUnits.filter((u) => u.team === "blue" && u.role === "sniper" && u.fired)
  const blueActiveSnipers = prevSim.finalUnits.filter((u) => u.team === "blue" && u.role === "sniper" && u.alive)
  const redFinalUnits = prevSim.finalUnits.filter((u) => u.team === "red")

  // 1. Intercept Blue sniper lasers with a timely Shield reflection
  for (const bs of blueSnipers) {
    const dx = Math.cos(bs.angle)
    const dy = Math.sin(bs.angle)
    for (const dRay of [130, 175, 225]) {
      const sx = clamp(bs.x + dx * dRay, 65, W - 65)
      const sy = clamp(bs.y + dy * dRay, 110, 330)
      const startX = clamp(sx, 55, W - 55)
      const path = trimPathToMax(makeSmartPath(startX, 50, sx, sy, arenaId), "shield")
      const end = path[path.length - 1]
      const arriveTick = Math.round((pathLength(path) / SPEEDS.shield) * TPS)
      if (arriveTick + 3 <= bs.firedTick && dist(end.x, end.y, bs.x + dx * dRay, bs.y + dy * dRay) < 18) {
        candidates.push({ role: "shield", path, angle: bs.angle + Math.PI / 2 })
      }
    }
  }

  // 2. Snipe Blue core carriers with clear line of sight (respecting obstacles & friendly fire)
  for (const bc of blueCarriers) {
    for (const sampleTick of [78, 108, 138]) {
      const f = prevSim.frames[clamp(sampleTick, 0, TOTAL_TICKS)]
      const sc = f.cores.find((c) => c.id === bc.id)
      if (!sc) continue
      for (const offsetX of [-85, 0, 85]) {
        const sx = clamp(sc.x + offsetX, 60, W - 60)
        const path = trimPathToMax(makeSmartPath(sx, 50, sx, 135, arenaId), "sniper")
        const end = path[path.length - 1]
        const fireTick = Math.round((pathLength(path) / SPEEDS.sniper) * TPS) + CHARGE_TICKS
        const leadF = prevSim.frames[clamp(fireTick, 0, TOTAL_TICKS)]
        const leadCore = leadF.cores.find((c) => c.id === bc.id) || sc
        if (hasClearShot(end.x, end.y, leadCore.x, leadCore.y, redFinalUnits, arenaId)) {
          candidates.push({ role: "sniper", path, angle: Math.atan2(leadCore.y - end.y, leadCore.x - end.x) })
        }
      }
    }
  }

  // 3. Rush free cores avoiding obstacles (direct + flank)
  for (const fc of freeCores) {
    const sx = clamp(fc.x, 55, W - 55)
    const p1 = makeSmartPath(sx, 48, fc.x, fc.y, arenaId)
    const p2 = makeSmartPath(fc.x, fc.y, sx, 60, arenaId)
    candidates.push({ role: "runner", path: trimPathToMax([...p1, ...p2.slice(1)], "runner"), angle: Math.PI / 2 })

    const flankX = clamp(fc.x + (fc.x < 300 ? 75 : -75), 55, W - 55)
    const fp1 = makeSmartPath(flankX, 48, fc.x, fc.y, arenaId)
    const fp2 = makeSmartPath(fc.x, fc.y, flankX, 60, arenaId)
    candidates.push({ role: "runner", path: trimPathToMax([...fp1, ...fp2.slice(1)], "runner"), angle: Math.PI / 2 })
  }

  // 4. Ram exposed Blue snipers or hold a lane
  for (const bs of blueActiveSnipers) {
    const sx = clamp(bs.x, 55, W - 55)
    candidates.push({
      role: "runner",
      path: trimPathToMax(makeSmartPath(sx, 48, bs.x, bs.y, arenaId), "runner"),
      angle: Math.PI / 2,
    })
  }

  for (const sx of [160, 300, 440]) {
    const path = trimPathToMax(makeSmartPath(sx, 50, sx, 145, arenaId), "sniper")
    const end = path[path.length - 1]
    if (hasClearShot(end.x, end.y, 300, 330, redFinalUnits, arenaId)) {
      candidates.push({ role: "sniper", path, angle: Math.atan2(330 - end.y, 300 - end.x) })
    }
  }

  if (candidates.length === 0) {
    const sx = 120 + Math.random() * 360
    const path = trimPathToMax(makeSmartPath(sx, 50, sx, 145, arenaId), "sniper")
    candidates.push({ role: "sniper", path, angle: Math.atan2(300 - 145, 300 - sx) })
  }

  const newRedId = `r${redPlans.length}`
  const scored = candidates.map((cand) => {
    const sim = runSimulation(knownBluePlans, [...redPlans, cand], prevSim, options)
    const sc = sim.scores
    const newUnit = sim.finalUnits.find((u) => u.id === newRedId)
    const survivedBonus = newUnit && newUnit.alive ? 10 : -14
    const paradoxBonus = sim.stats.paradoxCount * 14 + sim.stats.ricochetKills * 16 + sim.stats.ramKills * 10
    const score = (sc.red - sc.blue) * 45 + (sc.redAlive - sc.blueAlive) * 14 + survivedBonus + paradoxBonus
    return { cand, score }
  })

  scored.sort((a, b) => b.score - a.score)
  const topScore = scored[0].score
  const topPool = scored.filter((item) => item.score >= topScore - 10).slice(0, 3)
  return topPool[Math.floor(Math.random() * topPool.length)].cand
}

export function getTutorialOpponentMove(round: number): UnitPlan {
  if (round === 1) {
    const p1 = makeStraightPath(470, 50, 470, 300)
    const p2 = makeStraightPath(470, 300, 470, 70)
    return { role: "runner", path: trimPathToMax([...p1, ...p2.slice(1)], "runner"), angle: Math.PI / 2 }
  }
  if (round === 2) {
    // Walks from (105,50) to (300,195) -> arrives tick 116, fires straight down at tick 140 (2.33s)
    const path = trimPathToMax(makeStraightPath(105, 50, 300, 195), "sniper")
    return { role: "sniper", path, angle: Math.PI / 2 }
  }
  // Round 3: distant flank sniper so player wins cleanly upon saving Runner #1
  const path = trimPathToMax(makeStraightPath(110, 50, 110, 140), "sniper")
  return { role: "sniper", path, angle: Math.PI / 2 }
}

export function getTutorialRequiredRole(round: number): Role {
  return round === 1 ? "runner" : round === 2 ? "sniper" : "shield"
}
