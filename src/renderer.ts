import {
  BASE_H,
  CHARGE_TICKS,
  CORE_RADIUS,
  DT,
  H,
  SHIELD_HALF_LEN,
  SPEEDS,
  TOTAL_TICKS,
  TPS,
  UNIT_RADIUS,
  W,
} from "./types"
import type {
  ArenaId,
  GameMode,
  GamePhase,
  Point,
  Role,
  SavedUnitDiff,
  SimCoreSnapshot,
  SimLaserSnapshot,
  SimResult,
  SimUnitSnapshot,
  Team,
  UnitPlan,
} from "./types"
import { clamp, getArena, getUnitSpeed, pathLength, samplePath, traceLaser } from "./sim"
import type { TraceLaserUnit } from "./sim"

export interface PopupMsg {
  text: string
  x: number
  y: number
  color: string
  life: number
}

export interface SparkParticle {
  active: boolean
  x: number
  y: number
  vx: number
  vy: number
  size: number
  color: string
  life: number
}

export interface PulseRing {
  active: boolean
  x: number
  y: number
  radius: number
  maxRadius: number
  color: string
  life: number
}

export interface RenderInput {
  arenaId: ArenaId
  blueOverclock: boolean
  phase: GamePhase
  mode: GameMode
  round: number
  planningTeam: Team
  bluePlans: UnitPlan[]
  redPlans: UnitPlan[]
  draftPlan: UnitPlan | null
  previewTick: number
  playTick: number
  rewindProg: number
  prevSim: SimResult | null
  currentSim: SimResult | null
  popups: PopupMsg[]
  sparks: SparkParticle[]
  rings: PulseRing[]
  animTime: number
}

export function getHandlePos(plan: UnitPlan | null): { cx: number; cy: number; hx: number; hy: number } | null {
  if (!plan || !plan.path || plan.path.length === 0) return null
  if (plan.role === "runner" || plan.role === "eon") return null
  const end = plan.path[plan.path.length - 1]
  const r = 52
  return {
    cx: end.x,
    cy: end.y,
    hx: end.x + Math.cos(plan.angle) * r,
    hy: end.y + Math.sin(plan.angle) * r,
  }
}

export class ArenaRenderer {
  readonly canvas: Canvas
  private bgBitmaps: Partial<Record<ArenaId, Bitmap>> = {}

  constructor() {
    this.canvas = new Canvas(W, H, { pixelRatio: 2 })
    this.bgBitmaps.standard = this.buildArenaBitmap("standard")
  }

  private getBgBitmap(arenaId: ArenaId): Bitmap {
    const cached = this.bgBitmaps[arenaId]
    if (cached) return cached
    const bmp = this.buildArenaBitmap(arenaId)
    this.bgBitmaps[arenaId] = bmp
    return bmp
  }

  private buildArenaBitmap(arenaId: ArenaId): Bitmap {
    const arena = getArena(arenaId)
    const isCitadel = arenaId === "citadel"
    const isRift = arenaId === "rift"
    const isPrism = arenaId === "prism"
    const isReactor = arenaId === "reactor"
    const c = new Canvas(W, H, { pixelRatio: 2 })
    const bgGrad = c.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * 0.72)
    bgGrad.addColorStop(0, isReactor ? "#3a2110" : isPrism ? "#10284a" : isRift ? "#25103e" : isCitadel ? "#17112b" : "#0e172c")
    bgGrad.addColorStop(1, isReactor ? "#120c08" : isPrism ? "#060d1f" : isRift ? "#0d071a" : isCitadel ? "#080612" : "#060a14")
    c.fillStyle = bgGrad
    c.fillRect(0, 0, W, H)

    // Tactical grid
    c.strokeStyle = isReactor ? "rgba(251,146,60,0.10)" : isPrism ? "rgba(72,150,255,0.12)" : isRift || isCitadel ? "rgba(168, 85, 247, 0.10)" : "rgba(0, 240, 255, 0.045)"
    c.lineWidth = 1
    for (let g = 50; g < W; g += 50) {
      c.beginPath().moveTo(g, 0).lineTo(g, H).stroke()
      c.beginPath().moveTo(0, g).lineTo(W, g).stroke()
    }

    if(isPrism){c.save();c.strokeStyle="rgba(0,245,160,0.07)";c.lineWidth=1;for(let d=-H;d<=W;d+=34){c.beginPath().moveTo(d,0).lineTo(d+H,H).stroke()}c.strokeStyle="rgba(80,140,255,0.08)";for(let d=0;d<W+H;d+=70){c.beginPath().moveTo(d,0).lineTo(d-H,H).stroke()}c.restore()}
    if(isReactor){c.save();c.translate(W/2,H/2);for(let rr=54;rr<=220;rr+=28){c.strokeStyle=rr%56===0?"rgba(251,146,60,0.14)":"rgba(255,190,90,0.06)";c.lineWidth=rr%56===0?2:1;c.beginPath().arc(0,0,rr,0,Math.PI*2).stroke()}c.restore()}
    // Center line & core rings
    c.strokeStyle = "rgba(255, 255, 255, 0.09)"
    c.lineWidth = 1.5
    c.setLineDash([8, 8])
    c.beginPath().moveTo(0, H / 2).lineTo(W, H / 2).stroke()
    c.setLineDash([])
    c.strokeStyle = "rgba(255, 209, 102, 0.14)"
    c.beginPath().arc(W / 2, H / 2, 44, 0, Math.PI * 2).stroke()

    // Red base (top)
    const rg = c.createLinearGradient(0, 0, 0, BASE_H)
    rg.addColorStop(0, "rgba(255, 46, 99, 0.30)")
    rg.addColorStop(1, "rgba(255, 46, 99, 0.03)")
    c.fillStyle = rg
    c.fillRect(0, 0, W, BASE_H)
    c.strokeStyle = "rgba(255, 46, 99, 0.55)"
    c.lineWidth = 2
    c.beginPath().moveTo(0, BASE_H).lineTo(W, BASE_H).stroke()

    // Blue base (bottom)
    const bg = c.createLinearGradient(0, H - BASE_H, 0, H)
    bg.addColorStop(0, "rgba(0, 240, 255, 0.03)")
    bg.addColorStop(1, "rgba(0, 240, 255, 0.30)")
    c.fillStyle = bg
    c.fillRect(0, H - BASE_H, W, BASE_H)
    c.strokeStyle = "rgba(0, 240, 255, 0.55)"
    c.lineWidth = 2
    c.beginPath().moveTo(0, H - BASE_H).lineTo(W, H - BASE_H).stroke()

    c.font = "bold 14px sans-serif"
    c.textAlign = "center"
    c.fillStyle = "rgba(255, 115, 150, 0.78)"
    c.fillText("▲ БАЗА ВРАГА", W / 2, 22)
    c.fillStyle = "rgba(115, 244, 255, 0.82)"
    c.fillText("▼ ТВОЯ БАЗА  •  ДОСТАВКА +2", W / 2, H - 18)

    for (const r of arena.obstacles) {
      c.fillStyle = "rgba(0, 0, 0, 0.45)"
      c.beginPath().roundRect(r.x + 3, r.y + 5, r.w, r.h, 6).fill()

      const obGrad = c.createLinearGradient(r.x, r.y, r.x, r.y + r.h)
      obGrad.addColorStop(0, isRift || isCitadel ? "#322354" : "#223359")
      obGrad.addColorStop(1, isRift || isCitadel ? "#17102a" : "#121b33")
      c.fillStyle = obGrad
      c.strokeStyle = isRift || isCitadel ? "rgba(192, 132, 252, 0.60)" : "rgba(130, 185, 255, 0.55)"
      c.lineWidth = 2
      c.beginPath().moveTo(r.x+7,r.y).lineTo(r.x+r.w-7,r.y).lineTo(r.x+r.w,r.y+7).lineTo(r.x+r.w,r.y+r.h-7).lineTo(r.x+r.w-7,r.y+r.h).lineTo(r.x+7,r.y+r.h).lineTo(r.x,r.y+r.h-7).lineTo(r.x,r.y+7).closePath().fill().stroke()
      c.fillStyle = "rgba(2,7,18,0.72)"
      c.beginPath().roundRect(r.x+7,r.y+4,Math.max(2,r.w-14),Math.max(2,r.h-8),3).fill()
      c.strokeStyle = "rgba(220,240,255,0.16)";c.lineWidth=1
      c.beginPath().moveTo(r.x+9,r.y+3).lineTo(r.x+r.w-9,r.y+3).stroke()
      c.fillStyle = isPrism ? "rgba(0,245,160,0.34)" : isReactor ? "rgba(251,146,60,0.34)" : isRift || isCitadel ? "rgba(168, 85, 247, 0.34)" : "rgba(0, 240, 255, 0.24)"
      c.fillRect(r.x + 10, r.y + r.h / 2 - 2, r.w - 20, 4)
    }

    // Arena frame border
    c.strokeStyle=isRift||isCitadel?"rgba(192,132,252,0.55)":isPrism?"rgba(0,245,160,0.48)":isReactor?"rgba(251,146,60,0.55)":"rgba(0,240,255,0.32)";c.lineWidth=3;c.strokeRect(1.5,1.5,W-3,H-3)
    c.strokeStyle=isPrism?"#00f5a0":isReactor?"#fb923c":"#c084fc";c.lineWidth=4
    for(const [x,y,sx,sy] of [[12,12,1,1],[W-12,12,-1,1],[12,H-12,1,-1],[W-12,H-12,-1,-1]] as const){c.beginPath().moveTo(x,y+sy*34).lineTo(x,y).lineTo(x+sx*34,y).stroke()}

    const bmp = c.toBitmap()
    c.destroy()
    return bmp
  }

  private drawPortals(c: Canvas, arenaId: ArenaId, time: number): void {
    const portals = getArena(arenaId).portals
    if (!portals) return
    c.save()
    c.strokeStyle = "rgba(168, 85, 247, 0.28)"
    c.lineWidth = 2
    c.setLineDash([7, 9])
    c.beginPath().moveTo(portals.a.x, portals.a.y).lineTo(portals.b.x, portals.b.y).stroke()
    c.setLineDash([])
    for (const [p, color, phase] of [[portals.a, "#00f0ff", 0], [portals.b, "#ff5bd6", 1.7]] as const) {
      c.save()
      c.translate(p.x, p.y)
      const pulse = 0.72 + Math.sin(time * 3.4 + phase) * 0.16
      c.globalAlpha = pulse
      c.strokeStyle = color
      c.lineWidth = 3
      c.beginPath().arc(0, 0, p.radius + 4, 0, Math.PI * 2).stroke()
      for (let ring = 0; ring < 3; ring++) {
        c.save();c.rotate(time * (ring % 2 === 0 ? 0.9 : -1.15) + phase + ring * 2.1)
        c.strokeStyle = ring === 1 ? "#c084fc" : color;c.lineWidth = ring === 1 ? 2 : 1.5
        c.beginPath().arc(0,0,p.radius-3-ring*4,-0.75,1.65).stroke();c.restore()
      }
      // Rotating spiral filaments and deterministic sparks make the portals read as vortices.
      for(let arm=0;arm<4;arm++){c.save();c.rotate(time*(arm%2? -1.1:1.35)+phase+arm*Math.PI/2);c.strokeStyle=arm%2?"rgba(255,255,255,0.78)":"rgba(192,132,252,0.9)";c.lineWidth=1.5;c.beginPath().arc(0,0,p.radius-9,-1.25,0.55).stroke();c.restore()}
      for(let spark=0;spark<7;spark++){const q=time*2.2+phase+spark*2.399,r0=p.radius+5+((spark*7)%11);c.fillStyle="rgba(245,208,254,0.8)";c.beginPath().arc(Math.cos(q)*r0,Math.sin(q)*r0,1.2+(spark%3)*0.35,0,Math.PI*2).fill()}
      c.fillStyle = "#f5d0fe"
      c.beginPath().arc(0, 0, 5 + Math.sin(time * 5 + phase) * 1.5, 0, Math.PI * 2).fill()
      c.restore()
    }
    c.restore()
  }

  private drawArenaOverlays(c: Canvas, arenaId: ArenaId, time: number, tick: number): void {
    const arena = getArena(arenaId)
    c.save()
    c.globalAlpha = 0.94 + Math.sin(time * 4) * 0.06
    for (const panel of arena.speedPanels ?? []) {
      c.fillStyle = "rgba(251,146,60,0.22)"
      c.strokeStyle = "rgba(251,146,60,0.9)"
      c.lineWidth = 2
      c.beginPath().roundRect(panel.x, panel.y, panel.w, panel.h, 12).fill().stroke()
      c.fillStyle = "#fed7aa"
      c.font = "bold 12px monospace"
      c.textAlign = "center"
      const flow=(time*42)%22
      c.fillText(">>>", panel.x + panel.w / 2 + Math.sin(flow/22*Math.PI*2)*4, panel.y + panel.h / 2 - 8)
      c.font="bold 9px monospace";c.fillText("1.6×",panel.x+panel.w/2,panel.y+panel.h/2+12)
      for (let k=0;k<3;k++) {
        const yy=panel.y+panel.h/2-18+k*18
        c.beginPath().moveTo(panel.x+panel.w/2-10,yy).lineTo(panel.x+panel.w/2,yy+6).lineTo(panel.x+panel.w/2+10,yy).stroke()
      }
    }
    for (const m of arena.mirrors ?? []) {
      c.strokeStyle = "rgba(0,245,160,0.20)"
      c.lineWidth = 18
      c.beginPath().moveTo(m[0].x,m[0].y).lineTo(m[1].x,m[1].y).stroke()
      c.strokeStyle = "#00f5a0"
      c.lineWidth = 5
      c.beginPath().moveTo(m[0].x,m[0].y).lineTo(m[1].x,m[1].y).stroke()
      c.fillStyle = "#ffffff"
      c.beginPath().arc(m[0].x,m[0].y,4,0,Math.PI*2).arc(m[1].x,m[1].y,4,0,Math.PI*2).fill()
      const shine=(time*0.55)%1, sx=m[0].x+(m[1].x-m[0].x)*shine, sy=m[0].y+(m[1].y-m[0].y)*shine
      c.strokeStyle="rgba(255,255,255,0.95)";c.lineWidth=2;c.beginPath().moveTo(sx-8,sy-5).lineTo(sx+8,sy+5).stroke()
      c.fillStyle="#ffffff";c.beginPath().arc(sx,sy,3,0,Math.PI*2).fill()
    }
    if (arena.reactorDoor) {
      const d=arena.reactorDoor, opened=tick>=Math.round(1.5*TPS)
      c.fillStyle = opened ? "#10111c" : "#6b3414"
      c.fillRect(d.x,d.y,d.w,d.h)
      c.strokeStyle = opened ? "rgba(251,146,60,0.45)" : "#fb923c"
      c.lineWidth = 3
      c.strokeRect(d.x,d.y,d.w,d.h)
      if (!opened) {
        c.strokeStyle="#fed7aa"; c.lineWidth=2
        c.beginPath().moveTo(d.x+5,d.y+5).lineTo(d.x+d.w-5,d.y+d.h-5).moveTo(d.x+d.w-5,d.y+5).lineTo(d.x+5,d.y+d.h-5).stroke()
      } else {
        c.strokeStyle="rgba(251,146,60,0.7)"; c.lineWidth=2
        c.beginPath().moveTo(d.x+5,d.y+5).lineTo(d.x+5,d.y+d.h-5).moveTo(d.x+d.w-5,d.y+5).lineTo(d.x+d.w-5,d.y+d.h-5).stroke()
      }
      c.strokeStyle="rgba(251,146,60,0.45)"; c.lineWidth=3
      c.beginPath().arc(W/2,H/2,58,-Math.PI/2,-Math.PI/2+Math.PI*2*Math.min(1,tick/90)).stroke()
      c.fillStyle="#fed7aa"; c.font="bold 11px monospace"; c.textAlign="center"
      c.fillText(opened?"REACTOR OPEN":"1.50s GATE",W/2,H/2+74)
    }
    c.restore()
  }

  private drawEchoMarkers(c: Canvas, sim: SimResult | null): void {
    if (!sim) return
    c.save()
    for (const u of sim.finalUnits) {
      if (u.alive || u.deathTick < 0) continue
      c.globalAlpha=0.5+Math.sin(u.deathTick*0.1)*0.12
      c.strokeStyle="#c084fc"; c.lineWidth=2; c.setLineDash([4,5])
      c.beginPath().arc(u.x,u.y,22,0,Math.PI*2).stroke(); c.setLineDash([])
      c.fillStyle="#e9d5ff"; c.font="bold 10px monospace"; c.textAlign="center"
      c.fillText(`☠ ${(u.deathTick / TPS).toFixed(1)}с`,u.x,u.y-29)
    }
    c.restore()
  }

  private drawCore(c: Canvas, core: SimCoreSnapshot, pulse: number): void {
    if (core.deliveredBy) return
    c.save()
    c.translate(core.x, core.y)
    const r = CORE_RADIUS + Math.sin(pulse * 4.5 + core.id) * 1.3
    const grad = c.createRadialGradient(0, 0, 2, 0, 0, r * 2.2)
    grad.addColorStop(0, "rgba(255, 225, 130, 0.85)")
    grad.addColorStop(0.55, "rgba(255, 185, 60, 0.25)")
    grad.addColorStop(1, "rgba(255, 209, 102, 0)")
    c.fillStyle = grad
    c.beginPath().arc(0, 0, r * 2.2, 0, Math.PI * 2).fill()

    c.rotate(pulse * 1.2 + core.id)
    c.fillStyle = "#ffb703"
    c.strokeStyle = "#fff8db"
    c.lineWidth = 2
    c.beginPath()
      .moveTo(0, -r)
      .lineTo(r * 0.82, 0)
      .lineTo(0, r)
      .lineTo(-r * 0.82, 0)
      .closePath()
      .fill()
      .stroke()
    c.restore()
  }

  private drawSavedGhost(c: Canvas, saved: SavedUnitDiff, tick: number): void {
    if (saved.oldDeathTick < 0 || tick < saved.oldDeathTick || tick > saved.oldDeathTick + 65) return
    const prog = (tick - saved.oldDeathTick) / 65
    const fade = 1 - prog
    const teamCol = saved.team === "blue" ? "#00f0ff" : "#ff2e63"
    c.save()
    c.translate(saved.oldDeathX, saved.oldDeathY)
    c.globalAlpha = 0.65 * fade
    c.strokeStyle = teamCol
    c.lineWidth = 2.5
    c.beginPath().moveTo(-9, -9).lineTo(9, 9).moveTo(9, -9).lineTo(-9, 9).stroke()

    c.globalAlpha = 0.72 * fade
    c.strokeStyle = "#a855f7"
    c.lineWidth = 2
    c.setLineDash([4, 4])
    c.beginPath().arc(0, 0, UNIT_RADIUS + prog * 22, 0, Math.PI * 2).stroke()
    c.setLineDash([])

    c.globalAlpha = 0.9 * fade
    c.fillStyle = "#e9d5ff"
    c.font = "bold 10px sans-serif"
    c.textAlign = "center"
    c.fillText("БЫЛА СМЕРТЬ", 0, -UNIT_RADIUS - 6)
    c.restore()
  }

  private drawUnit(c: Canvas, u: Partial<SimUnitSnapshot> & { team: Team; role: Role; x: number; y: number; angle: number; moveAngle: number; alive: boolean }, alpha = 1.0, isNewThisRound = false, animTime = 0): void {
    if (!u.alive) {
      c.save()
      c.globalAlpha = 0.35 * alpha
      c.strokeStyle = u.team === "blue" ? "#00f0ff" : "#ff2e63"
      c.lineWidth = 2.5
      c.lineCap = "round"
      c.beginPath()
        .moveTo(u.x - 9, u.y - 9)
        .lineTo(u.x + 9, u.y + 9)
        .moveTo(u.x + 9, u.y - 9)
        .lineTo(u.x - 9, u.y + 9)
        .stroke()
      c.beginPath().arc(u.x, u.y, 12, 0, Math.PI * 2)
      c.lineWidth = 1
      c.stroke()
      c.restore()
      return
    }

    const isBlue = u.team === "blue"
    const col = isBlue ? "#00f0ff" : "#ff2e63"
    const colSoft = isBlue ? "rgba(0, 240, 255, 0.22)" : "rgba(255, 46, 99, 0.22)"
    const hullDark = isBlue ? "#0b1930" : "#260d1c"
    const hullMid = isBlue ? "#132a4f" : "#3d152c"

    c.save()
    c.globalAlpha = alpha
    c.translate(u.x, u.y)

    if (isNewThisRound) {
      c.save()
      const pulseR = UNIT_RADIUS + 8 + Math.sin(animTime * 10) * 2
      c.strokeStyle = "#ffd166"
      c.lineWidth = 2
      c.globalAlpha = 0.85 * alpha
      c.setLineDash([5, 4])
      c.beginPath().arc(0, 0, pulseR, 0, Math.PI * 2).stroke()
      c.setLineDash([])
      c.restore()
    }

    if (u.carrying) {
      c.save()
      c.strokeStyle = "rgba(255, 209, 102, 0.82)"
      c.lineWidth = 2.2
      c.beginPath().arc(0, 0, UNIT_RADIUS + 5, 0, Math.PI * 2).stroke()
      c.restore()
    }

    if (u.role === "sniper" && u.charging) {
      const prog = u.chargeProg ?? 0
      c.save()
      c.strokeStyle = col
      c.globalAlpha = (0.35 + prog * 0.55) * alpha
      c.lineWidth = 1.5 + prog * 1.5
      c.setLineDash([7, 6])
      c.beginPath().moveTo(0, 0).lineTo(Math.cos(u.angle) * 650, Math.sin(u.angle) * 650).stroke()
      c.setLineDash([])
      c.lineWidth = 3
      c.beginPath().arc(0, 0, UNIT_RADIUS + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog).stroke()
      c.restore()
    }

    if (u.role === "eon" && u.deployed) {
      c.save()
      c.globalAlpha = 0.14 + Math.sin(animTime * 3) * 0.04
      c.fillStyle = "#a855f7"
      c.beginPath().arc(0, 0, 88, 0, Math.PI * 2).fill()
      c.globalAlpha = 0.7
      c.strokeStyle = "#c084fc"
      c.lineWidth = 2
      c.beginPath().arc(0, 0, 88, 0, Math.PI * 2).stroke()
      for (let k = 0; k < 12; k++) {
        const a = (k * Math.PI) / 6
        c.beginPath().moveTo(Math.cos(a) * 78, Math.sin(a) * 78).lineTo(Math.cos(a) * 88, Math.sin(a) * 88).stroke()
      }
      c.restore()
    }
    if (u.role === "shield" && u.deployed) {
      c.save()
      c.rotate(u.angle)
      c.strokeStyle = "rgba(46, 229, 157, 0.38)"
      c.lineWidth = 12
      c.lineCap = "round"
      c.beginPath().moveTo(-SHIELD_HALF_LEN, 0).lineTo(SHIELD_HALF_LEN, 0).stroke()
      c.strokeStyle = "#a7ffeb"
      c.lineWidth = 5
      c.beginPath().moveTo(-SHIELD_HALF_LEN, 0).lineTo(SHIELD_HALF_LEN, 0).stroke()
      c.strokeStyle = "#ffffff"
      c.lineWidth = 1.8
      c.stroke()
      c.fillStyle = "#2ee59d"
      c.beginPath().arc(-SHIELD_HALF_LEN, 0, 3.5, 0, Math.PI * 2).arc(SHIELD_HALF_LEN, 0, 3.5, 0, Math.PI * 2).fill()
      c.restore()
    }

    c.fillStyle = colSoft
    c.beginPath().arc(0, 0, UNIT_RADIUS + 3, 0, Math.PI * 2).fill()

    if (u.role === "runner") {
      c.rotate(u.moveAngle)
      if (u.moving) {
        const flicker = 6 + Math.sin(animTime * 42 + (u.roundAdded || 0)) * 3
        c.fillStyle = "rgba(255, 209, 102, 0.85)"
        c.beginPath()
          .moveTo(-UNIT_RADIUS + 4, -4.5)
          .lineTo(-UNIT_RADIUS - flicker, 0)
          .lineTo(-UNIT_RADIUS + 4, 4.5)
          .closePath()
          .fill()
      }
      for (let ghost=5;ghost>=1;ghost--) {
        c.save(); c.globalAlpha=alpha*(0.11-ghost*0.012); c.translate(-ghost*4,0)
        c.fillStyle=col; c.beginPath().moveTo(UNIT_RADIUS+3,0).lineTo(2,-UNIT_RADIUS+4).lineTo(-UNIT_RADIUS+1,-UNIT_RADIUS).lineTo(-UNIT_RADIUS+6,-4).lineTo(-UNIT_RADIUS+6,4).lineTo(-UNIT_RADIUS+1,UNIT_RADIUS).lineTo(2,UNIT_RADIUS-4).closePath().fill(); c.restore()
      }
      c.fillStyle = hullDark
      c.strokeStyle = col
      c.lineWidth = 2.4
      c.beginPath()
        .moveTo(UNIT_RADIUS + 4, 0)
        .lineTo(2, -UNIT_RADIUS + 4)
        .lineTo(-UNIT_RADIUS + 1, -UNIT_RADIUS)
        .lineTo(-UNIT_RADIUS + 6, -4)
        .lineTo(-UNIT_RADIUS + 6, 4)
        .lineTo(-UNIT_RADIUS + 1, UNIT_RADIUS)
        .lineTo(2, UNIT_RADIUS - 4)
        .closePath()
        .fill()
        .stroke()
      c.fillStyle = "#ffffff"
      c.beginPath().moveTo(UNIT_RADIUS - 2, 0).lineTo(4, -3).lineTo(4, 3).closePath().fill()
    } else if (u.role === "sniper") {
      c.strokeStyle = col
      c.lineWidth = 3
      c.lineCap = "round"
      const supportReach = UNIT_RADIUS + 1 + (u.charging ? (u.chargeProg ?? 0) * 8 : 0)
      for (let i = 0; i < 4; i++) {
        const sa = Math.PI / 4 + (Math.PI / 2) * i
        c.beginPath().moveTo(Math.cos(sa) * 8, Math.sin(sa) * 8).lineTo(Math.cos(sa) * supportReach, Math.sin(sa) * supportReach).stroke()
      }
      c.fillStyle = hullDark
      c.lineWidth = 2.5
      c.beginPath().arc(0, 0, UNIT_RADIUS - 2, 0, Math.PI * 2).fill().stroke()
      const recoilOff = (u.recoil || 0) * 5
      c.rotate(u.angle)
      c.fillStyle = hullMid
      c.lineWidth = 2
      c.beginPath().roundRect(-8 - recoilOff, -6, 18, 12, 4).fill().stroke()
      c.strokeStyle = "#e2e8f0"
      c.lineWidth = 2.2
      c.beginPath()
        .moveTo(4 - recoilOff, -3.2)
        .lineTo(UNIT_RADIUS + 10 - recoilOff, -3.2)
        .moveTo(4 - recoilOff, 3.2)
        .lineTo(UNIT_RADIUS + 10 - recoilOff, 3.2)
        .stroke()
      c.fillStyle = u.charging ? "#ffd166" : col
      c.beginPath().arc(UNIT_RADIUS + 8 - recoilOff, 0, u.charging ? 2.8 : 2, 0, Math.PI * 2).fill()
      // Muzzle flash right after firing
      if ((u.recoil || 0) > 0.25) {
        const fScale = u.recoil || 0
        c.fillStyle = "#ffffff"
        c.beginPath().arc(UNIT_RADIUS + 11, 0, 5.5 * fScale, 0, Math.PI * 2).fill()
        c.fillStyle = col
        c.beginPath().arc(UNIT_RADIUS + 13, 0, 9 * fScale, 0, Math.PI * 2).stroke()
      }
    } else if (u.role === "shield") {
      c.fillStyle = hullDark
      c.strokeStyle = col
      c.lineWidth = 2.6
      c.beginPath()
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i
        const px = Math.cos(a) * (UNIT_RADIUS - 0.5)
        const py = Math.sin(a) * (UNIT_RADIUS - 0.5)
        if (i === 0) c.moveTo(px, py)
        else c.lineTo(px, py)
      }
      c.closePath().fill().stroke()
      c.fillStyle = hullMid
      c.strokeStyle = "#2ee59d"
      c.lineWidth = 1.6
      c.beginPath()
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i
        const px = Math.cos(a) * (UNIT_RADIUS - 6.5)
        const py = Math.sin(a) * (UNIT_RADIUS - 6.5)
        if (i === 0) c.moveTo(px, py)
        else c.lineTo(px, py)
      }
      c.closePath().fill().stroke()
    } else {
      c.strokeStyle="#c084fc"; c.lineWidth=2.5; c.fillStyle=hullDark
      c.beginPath().arc(0,0,UNIT_RADIUS-2,0,Math.PI*2).fill().stroke()
      c.save(); c.rotate(animTime*0.72); c.strokeStyle="#e9d5ff"; c.lineWidth=2
      c.beginPath().ellipse(0,0,UNIT_RADIUS+7,8,0,0,Math.PI*2).stroke(); c.restore()
      c.save(); c.rotate(-animTime*0.94); c.strokeStyle="#c084fc"; c.lineWidth=2
      c.beginPath().ellipse(0,0,UNIT_RADIUS+7,8,Math.PI/2,0,Math.PI*2).stroke(); c.restore()
      c.strokeStyle="#f5d0fe"; c.lineWidth=1.5
      c.beginPath().moveTo(-7,-8).lineTo(0,0).lineTo(7,-8).moveTo(-7,8).lineTo(0,0).lineTo(7,8).stroke()
      c.fillStyle="#c084fc"; c.beginPath().arc(0,0,6,0,Math.PI*2).fill()
    }
    // Reinforced armor, cockpit glass, stabilizers and gyroscopic details.
    c.save();c.translate(u.x,u.y);c.rotate(u.role==="runner"?u.moveAngle:u.angle);c.globalAlpha=alpha
    if(u.role==="runner"){c.fillStyle="#07101d";c.strokeStyle=col;c.lineWidth=1.7;c.beginPath().moveTo(20,0).lineTo(6,-13).lineTo(-7,-12).lineTo(-18,-19).lineTo(-13,-5).lineTo(-16,0).lineTo(-13,5).lineTo(-18,19).lineTo(-7,12).lineTo(6,13).closePath().fill().stroke();c.fillStyle="#8ffcff";c.beginPath().moveTo(9,-3).lineTo(2,-6).lineTo(-4,-4).lineTo(-4,4).lineTo(2,6).closePath().fill();for(const side of [-1,1]){c.fillStyle="#00eaff";c.globalAlpha=alpha*(.5+.5*Math.sin(animTime*28+side));c.beginPath().moveTo(-13,side*5).lineTo(-24,side*9).lineTo(-17,side*2).closePath().fill()}}
    else if(u.role==="sniper"){c.fillStyle="#101a2d";c.strokeStyle=col;c.lineWidth=2;c.beginPath();for(let k=0;k<8;k++){const q=Math.PI/8+k*Math.PI/4,x=Math.cos(q)*18,y=Math.sin(q)*18;k===0?c.moveTo(x,y):c.lineTo(x,y)}c.closePath().fill().stroke();c.strokeStyle="#7b91b6";c.lineWidth=3;for(const side of [-1,1]){c.beginPath().moveTo(-7,side*9).lineTo(-20,side*15).lineTo(-25,side*12).stroke()}const recoil=(u.recoil||0)*5;c.fillStyle="#1e3555";c.strokeStyle="#b9d8ff";c.lineWidth=1.5;c.beginPath().roundRect(1-recoil,-8,26,5,2).fill().stroke();c.beginPath().roundRect(1-recoil,3,26,5,2).fill().stroke();c.fillStyle="#ffd166";c.beginPath().roundRect(4-recoil,-2,18,4,2).fill()}
    else if(u.role==="shield"){c.fillStyle="#102238";c.strokeStyle="#00f5a0";c.lineWidth=2;c.beginPath().moveTo(18,0).lineTo(8,-16).lineTo(-8,-16).lineTo(-18,-7).lineTo(-18,7).lineTo(-8,16).lineTo(8,16).closePath().fill().stroke();for(const side of [-1,1]){c.fillStyle="#1c4051";c.strokeStyle="#9fffe0";c.beginPath().moveTo(-3,side*8).lineTo(-17,side*18).lineTo(-22,side*15).lineTo(-13,side*4).closePath().fill().stroke()}c.fillStyle="#eafff8";c.beginPath().arc(0,0,5,0,Math.PI*2).fill()}
    else{c.fillStyle="rgba(168,85,247,0.18)";c.strokeStyle="#d8b4fe";c.lineWidth=2;c.beginPath().arc(0,0,21,0,Math.PI*2).fill().stroke();c.save();c.rotate(animTime*1.35);c.strokeStyle="#f5d0fe";c.lineWidth=2.5;c.beginPath().ellipse(0,0,29,9,0,0,Math.PI*2).stroke();c.restore();c.save();c.rotate(-animTime*1.7);c.strokeStyle="#a78bfa";c.lineWidth=2;c.beginPath().ellipse(0,0,25,7,0,0,Math.PI*2).stroke();c.restore();c.strokeStyle="rgba(237,233,254,0.6)";c.lineWidth=1;for(let k=0;k<16;k++){const q=k*Math.PI/8,r1=25,r2=k%2===0?30:27;c.beginPath().moveTo(Math.cos(q)*r1,Math.sin(q)*r1).lineTo(Math.cos(q)*r2,Math.sin(q)*r2).stroke()}c.fillStyle="#fff";c.beginPath().arc(0,0,5.5,0,Math.PI*2).fill()}
    c.restore();c.restore()

    // Round badge
    c.save()
    c.globalAlpha = alpha
    c.fillStyle = "rgba(7, 11, 20, 0.85)"
    c.beginPath().arc(u.x, u.y, 6.8, 0, Math.PI * 2).fill()
    c.fillStyle = "#ffffff"
    c.font = "bold 9.5px sans-serif"
    c.textAlign = "center"
    c.textBaseline = "middle"
    c.fillText(String(u.roundAdded || ""), u.x, u.y + 0.5)
    if (isNewThisRound) {
      c.fillStyle = "#ffd166"
      c.font = "bold 10px sans-serif"
      c.fillText("★ НОВЫЙ", u.x, Math.max(14, u.y - UNIT_RADIUS - 13))
    }
    c.restore()
  }

  private drawLaser(c: Canvas, laser: SimLaserSnapshot, alphaScale = 1.0): void {
    c.save()
    c.lineCap = "round"
    for (const s of laser.segments) {
      c.strokeStyle = laser.color
      c.globalAlpha = laser.alpha * 0.25 * alphaScale
      c.lineWidth = 18
      c.beginPath().moveTo(s.x1, s.y1).lineTo(s.x2, s.y2).stroke()

      c.globalAlpha = laser.alpha * 0.65 * alphaScale
      c.lineWidth = 9
      c.beginPath().moveTo(s.x1, s.y1).lineTo(s.x2, s.y2).stroke()

      c.strokeStyle = "#ffffff"
      c.globalAlpha = laser.alpha * alphaScale
      c.lineWidth = 3.5
      c.beginPath().moveTo(s.x1, s.y1).lineTo(s.x2, s.y2).stroke()

      if (s.bounce > 0) {
        c.fillStyle = "#2ee59d"
        c.globalAlpha = laser.alpha * 0.9 * alphaScale
        c.beginPath().arc(s.x1, s.y1, 7 * laser.alpha, 0, Math.PI * 2).fill()
      }
    }
    c.restore()
  }

  private drawPathLine(c: Canvas, pts: Point[], color: string, dashed = true, alpha = 0.4): void {
    if (!pts || pts.length < 2) return
    c.save()
    c.globalAlpha = alpha
    c.strokeStyle = color
    c.lineWidth = dashed ? 2.5 : 4
    if (dashed) c.setLineDash([6, 6])
    c.lineCap = "round"
    c.lineJoin = "round"
    c.beginPath().moveTo(pts[0].x, pts[0].y)
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y)
    c.stroke()
    c.setLineDash([])
    c.restore()
  }

  private drawTutorialOverlay(c: Canvas, round: number, hasDraft: boolean, animTime: number): void {
    const pulse = 0.5 + 0.4 * Math.sin(animTime * 4.5)
    c.save()
    if (round === 1 && !hasDraft) {
      c.strokeStyle = `rgba(0, 240, 255, ${pulse})`
      c.lineWidth = 3
      c.setLineDash([8, 8])
      c.beginPath().moveTo(300, 540).lineTo(300, 300).lineTo(280, 535).stroke()
      c.setLineDash([])
      c.fillStyle = "#00f0ff"
      c.font = "bold 13px sans-serif"
      c.textAlign = "center"
      c.fillText("▲ ЗАБЕРИ ЯДРО БЕГУНОМ ▲", 300, 440)
    } else if (round === 2) {
      c.strokeStyle = `rgba(255, 209, 102, ${pulse})`
      c.lineWidth = 2.5
      c.setLineDash([6, 6])
      c.beginPath().arc(480, 420, 24, 0, Math.PI * 2).stroke()
      c.beginPath().moveTo(480, 420).lineTo(470, 295).stroke()
      c.setLineDash([])
      c.fillStyle = "#ffd166"
      c.font = "bold 12px sans-serif"
      c.textAlign = "center"
      c.fillText("ВЫЙДИ СНАЙПЕРОМ И ПРИЦЕЛЬСЯ", 410, 462)
    } else if (round === 3) {
      c.strokeStyle = `rgba(46, 229, 157, ${pulse})`
      c.lineWidth = 2.5
      c.setLineDash([6, 5])
      c.beginPath().arc(300, 265, 26, 0, Math.PI * 2).stroke()
      c.setLineDash([])
      c.strokeStyle = `rgba(167, 255, 235, ${pulse})`
      c.lineWidth = 4
      c.beginPath().moveTo(262, 265).lineTo(338, 265).stroke()
      c.fillStyle = "#2ee59d"
      c.font = "bold 12px sans-serif"
      c.textAlign = "center"
      c.fillText("ПОСТАВЬ ЩИТ ПЕРЕД ЛУЧОМ", 300, 230)
    }
    c.restore()
  }

  render(input: RenderInput): void {
    const c = this.canvas
    c.reset()
    c.drawImage(this.getBgBitmap(input.arenaId), 0, 0)
    this.drawPortals(c, input.arenaId, input.animTime)
    this.drawArenaOverlays(c, input.arenaId, input.animTime, input.phase === "plan" ? input.previewTick : input.playTick)
    this.drawEchoMarkers(c, input.prevSim)

    if (input.phase === "plan") {
      const teamCol = input.planningTeam === "blue" ? "#00f0ff" : "#ff2e63"
      const visibleBluePlans =
        input.mode === "pvp" && input.planningTeam === "red"
          ? input.bluePlans.slice(0, Math.max(0, input.round - 1))
          : input.bluePlans
      for (const p of visibleBluePlans) this.drawPathLine(c, p.path, "#00f0ff", true, 0.22)
      for (const p of input.redPlans) this.drawPathLine(c, p.path, "#ff2e63", true, 0.22)

      if (input.prevSim) {
        const f = input.prevSim.frames[clamp(Math.round(input.previewTick), 0, TOTAL_TICKS)]
        for (const core of f.cores) this.drawCore(c, core, input.animTime)
        for (const l of f.lasers) this.drawLaser(c, l, 0.65)
        for (const u of f.units) this.drawUnit(c, u, 0.58, false, input.animTime)
      } else {
        for (const core of getArena(input.arenaId).cores) {
          this.drawCore(c, { id: core.id, x: core.x, y: core.y, carrierId: null, deliveredBy: null }, input.animTime)
        }
        if (input.mode === "tutorial") {
          this.drawTutorialOverlay(c, input.round, !!input.draftPlan, input.animTime)
        } else if (!input.draftPlan && input.planningTeam === "blue") {
          c.save()
          const pulse = 0.45 + 0.4 * Math.sin(input.animTime * 4)
          c.strokeStyle = `rgba(0, 240, 255, ${pulse})`
          c.lineWidth = 3
          c.setLineDash([8, 8])
          c.beginPath().moveTo(300, 550).quadraticCurveTo(340, 430, 300, 315).stroke()
          c.setLineDash([])
          c.fillStyle = `rgba(0, 240, 255, ${0.75 + 0.25 * Math.sin(input.animTime * 4)})`
          c.font = "bold 13px sans-serif"
          c.textAlign = "center"
          c.fillText("▲ ПРОВЕДИ ОТ СИНЕЙ БАЗЫ К ЯДРУ ▲", 300, 465)
          c.restore()
        }
      }
      if (input.mode === "tutorial" && input.prevSim) {
        this.drawTutorialOverlay(c, input.round, !!input.draftPlan, input.animTime)
      }

      if (input.draftPlan && input.draftPlan.path.length > 0) {
        const dp = input.draftPlan
        this.drawPathLine(c, dp.path, teamCol, false, 0.92)
        const end = dp.path[dp.path.length - 1]
        const dpSpeed = getUnitSpeed(dp.role, input.planningTeam, input.blueOverclock)
        const arriveTick = clamp(Math.round((pathLength(dp.path) / dpSpeed) * TPS), 0, TOTAL_TICKS)

        // Endpoint marker + arrival timestamp
        c.save()
        c.strokeStyle = teamCol
        c.globalAlpha = 0.65
        c.lineWidth = 1.8
        c.setLineDash([4, 4])
        c.beginPath().arc(end.x, end.y, UNIT_RADIUS + 4, 0, Math.PI * 2).stroke()
        c.setLineDash([])
        if (dp.path.length > 1) {
          c.fillStyle = teamCol
          c.font = "bold 10px sans-serif"
          c.textAlign = "center"
          c.fillText(`${(arriveTick / TPS).toFixed(1)}с`, end.x, Math.min(H - 12, end.y + UNIT_RADIUS + 15))
        }
        c.restore()

        if (dp.role === "sniper" || dp.role === "shield") {
          const previewSimTick = clamp(arriveTick + (dp.role === "sniper" ? CHARGE_TICKS : 0), 0, TOTAL_TICKS)
          const refUnits: TraceLaserUnit[] = input.prevSim
            ? input.prevSim.frames[previewSimTick].units.map((u) => ({
                id: u.id,
                team: u.team,
                role: u.role,
                alive: u.alive,
                deployed: u.deployed,
                x: u.x,
                y: u.y,
                angle: u.angle,
              }))
            : []

          if (dp.role === "sniper") {
            const trace = traceLaser(end.x, end.y, dp.angle, "draft", refUnits, input.arenaId, previewSimTick)
            c.save()
            c.strokeStyle = teamCol
            c.lineWidth = 2.5
            c.setLineDash([8, 6])
            c.globalAlpha = 0.85
            for (const s of trace.segments) {
              c.beginPath().moveTo(s.x1, s.y1).lineTo(s.x2, s.y2).stroke()
            }
            c.setLineDash([])
            // Mark bounce/impact vertices
            for (let i = 0; i < trace.segments.length; i++) {
              const s = trace.segments[i]
              c.fillStyle = i < trace.segments.length - 1 ? "#2ee59d" : teamCol
              c.beginPath().arc(s.x2, s.y2, 4, 0, Math.PI * 2).fill()
            }
            c.restore()
          } else if (dp.role === "shield") {
            c.save()
            c.translate(end.x, end.y)
            c.rotate(dp.angle)
            c.strokeStyle = "#2ee59d"
            c.globalAlpha = 0.82
            c.lineWidth = 5
            c.lineCap = "round"
            c.beginPath().moveTo(-SHIELD_HALF_LEN, 0).lineTo(SHIELD_HALF_LEN, 0).stroke()
            c.restore()

            const draftShieldUnit: TraceLaserUnit = {
              id: "draft_sh",
              team: input.planningTeam,
              role: "shield",
              alive: true,
              deployed: true,
              x: end.x,
              y: end.y,
              angle: dp.angle,
            }
            const allSnipers = [
              ...visibleBluePlans.map((p, i) => ({ ...p, team: "blue" as Team, id: `b${i}` })),
              ...input.redPlans.map((p, i) => ({ ...p, team: "red" as Team, id: `r${i}` })),
            ].filter((p) => p.role === "sniper")

            let lateWarning = false
            for (const sn of allSnipers) {
              const prevUnit = input.prevSim ? input.prevSim.finalUnits.find((u) => u.id === sn.id) : undefined
              if (prevUnit && !prevUnit.fired) continue
              const snFireTick =
                prevUnit && prevUnit.firedTick >= 0
                  ? prevUnit.firedTick
                  : clamp(Math.round((pathLength(sn.path) / SPEEDS.sniper) * TPS) + CHARGE_TICKS, 0, TOTAL_TICKS)
              const sEnd = sn.path[sn.path.length - 1]
              const fireUnits: TraceLaserUnit[] = input.prevSim
                ? input.prevSim.frames[snFireTick].units.map((u) => ({
                    id: u.id,
                    team: u.team,
                    role: u.role,
                    alive: u.alive,
                    deployed: u.deployed,
                    x: u.x,
                    y: u.y,
                    angle: u.angle,
                  }))
                : []
              const trace = traceLaser(sEnd.x, sEnd.y, sn.angle, sn.id, [...fireUnits, draftShieldUnit], input.arenaId)
              if (trace.bounces > 0) {
                if (arriveTick <= snFireTick) {
                  c.save()
                  c.strokeStyle = "#2ee59d"
                  c.lineWidth = 2.5
                  c.setLineDash([6, 5])
                  for (const seg of trace.segments.slice(1)) {
                    c.beginPath().moveTo(seg.x1, seg.y1).lineTo(seg.x2, seg.y2).stroke()
                  }
                  c.setLineDash([])
                  c.restore()
                } else {
                  lateWarning = true
                }
              }
            }
            if (lateWarning) {
              c.save()
              c.fillStyle = "#ffd166"
              c.font = "bold 11px sans-serif"
              c.textAlign = "center"
              c.fillText("⚠ Щит не успеет к выстрелу!", end.x, Math.max(18, end.y - 26))
              c.restore()
            }
          }
        } else if (dp.role === "eon") {
          c.save()
          c.strokeStyle = "rgba(192, 132, 252, 0.55)"
          c.lineWidth = 1.8
          c.setLineDash([6, 5])
          c.beginPath().arc(end.x, end.y, 88, 0, Math.PI * 2).stroke()
          c.setLineDash([])
          c.restore()
        }

        const travel = input.previewTick * DT * dpSpeed
        const sample = samplePath(dp.path, travel)
        if (!sample.finished && dp.path.length > 1) {
          this.drawUnit(
            c,
            {
              team: input.planningTeam,
              role: dp.role,
              x: end.x,
              y: end.y,
              angle: dp.angle,
              moveAngle: sample.angle,
              alive: true,
              deployed: false,
              charging: false,
              roundAdded: input.round,
            },
            0.28,
            false,
            input.animTime,
          )
        }
        this.drawUnit(
          c,
          {
            team: input.planningTeam,
            role: dp.role,
            x: sample.x,
            y: sample.y,
            angle: dp.angle,
            moveAngle: sample.angle,
            alive: true,
            moving: !sample.finished && dp.path.length > 1,
            deployed: (dp.role === "shield" || dp.role === "eon") && sample.finished,
            charging: false,
            roundAdded: input.round,
          },
          0.96,
          false,
          input.animTime,
        )

        const handle = getHandlePos(dp)
        if (handle) {
          c.save()
          c.strokeStyle = "rgba(255,255,255,0.35)"
          c.lineWidth = 1.5
          c.beginPath().arc(handle.cx, handle.cy, 52, 0, Math.PI * 2).stroke()
          c.beginPath().moveTo(handle.cx, handle.cy).lineTo(handle.hx, handle.hy).stroke()

          c.fillStyle = "#ffd166"
          c.strokeStyle = "#070b14"
          c.lineWidth = 2.5
          c.beginPath().arc(handle.hx, handle.hy, 11, 0, Math.PI * 2).fill().stroke()

          c.fillStyle = "#070b14"
          c.font = "bold 11px sans-serif"
          c.textAlign = "center"
          c.textBaseline = "middle"
          c.fillText("↻", handle.hx, handle.hy + 0.5)
          c.restore()
        }
      }
    } else if (input.phase === "play" && input.currentSim) {
      const fIdx = clamp(input.playTick, 0, TOTAL_TICKS)
      const f = input.currentSim.frames[fIdx]
      for (const p of input.bluePlans) this.drawPathLine(c, p.path, "#00f0ff", true, 0.16)
      for (const p of input.redPlans) this.drawPathLine(c, p.path, "#ff2e63", true, 0.16)
      for (const core of f.cores) this.drawCore(c, core, input.animTime)
      for (const l of f.lasers) this.drawLaser(c, l, 1.0)
      if (input.currentSim.timelineDiff) {
        for (const sg of input.currentSim.timelineDiff.savedUnits) {
          this.drawSavedGhost(c, sg, fIdx)
        }
      }
      for (const u of f.units) this.drawUnit(c, u, 1.0, u.roundAdded === input.round, input.animTime)
    } else if (input.phase === "rewind" && input.currentSim) {
      const revTick = clamp(Math.round(TOTAL_TICKS * (1 - input.rewindProg)), 0, TOTAL_TICKS)
      const f = input.currentSim.frames[revTick]
      for (const core of f.cores) this.drawCore(c, core, input.animTime)
      for (const l of f.lasers) this.drawLaser(c, l, 0.7)
      if (input.currentSim.timelineDiff) {
        for (const sg of input.currentSim.timelineDiff.savedUnits) {
          this.drawSavedGhost(c, sg, revTick)
        }
      }
      for (const u of f.units) this.drawUnit(c, u, 0.85, u.roundAdded === input.round, input.animTime)

      c.save()
      c.fillStyle = "rgba(8, 12, 24, 0.18)"
      c.fillRect(0, 0, W, H)
      c.fillStyle = "rgba(0, 240, 255, 0.065)"
      for (let y = 0; y < H; y += 6) c.fillRect(0, y, W, 2)
      for (let i = 0; i < 3; i++) {
        const gy = ((Math.sin(input.animTime * 27 + i * 2.1) * 0.5 + 0.5) * (H - 40)) + 20
        c.fillStyle = i % 2 === 0 ? "rgba(0, 240, 255, 0.18)" : "rgba(255, 46, 99, 0.18)"
        c.fillRect(0, gy, W, 4)
      }
      c.fillStyle="rgba(0,240,255,0.12)"
      c.fillRect(((Math.sin(input.animTime*19)*0.5+0.5)*W)-2,0,3,H)
      c.fillStyle="rgba(255,46,99,0.12)"
      c.fillRect(((Math.cos(input.animTime*17)*0.5+0.5)*W)+2,0,3,H)
      c.fillStyle = "rgba(7, 11, 20, 0.86)"
      c.strokeStyle = "rgba(0, 240, 255, 0.45)"
      c.lineWidth = 1.5
      c.beginPath().roundRect(W / 2 - 104, 14, 208, 40, 10).fill().stroke()
      c.fillStyle = "#00f0ff"
      c.font = "bold 14px monospace"
      c.textAlign = "center"
      c.fillText("◄◄ REWIND -6X", W / 2, 34)
      c.fillStyle = "rgba(255,255,255,0.14)"
      c.fillRect(W / 2 - 84, 43, 168, 4)
      c.fillStyle = "#00f0ff"
      c.fillRect(W / 2 - 84, 43, 168 * (1 - input.rewindProg), 4)
      c.restore()
    }

    // Expanding rings (core pickup / delivery / paradox)
    for (const rg of input.rings) {
      if (!rg.active) continue
      c.save()
      c.globalAlpha = rg.life * 0.85
      c.strokeStyle = rg.color
      c.lineWidth = 2.5
      c.beginPath().arc(rg.x, rg.y, rg.radius, 0, Math.PI * 2).stroke()
      c.restore()
    }

    // Pooled sparks (capped at MAX_PARTICLES = 24)
    for (const sp of input.sparks) {
      if (!sp.active) continue
      c.save()
      c.globalAlpha = sp.life
      c.fillStyle = sp.color
      c.fillRect(sp.x - sp.size * 0.5, sp.y - sp.size * 0.5, sp.size, sp.size)
      c.restore()
    }

    // Floating event popups
    for (const pop of input.popups) {
      c.save()
      c.globalAlpha = clamp(pop.life * 1.4, 0, 1)
      c.font = "bold 14px sans-serif"
      c.textAlign = "center"
      c.strokeStyle = "rgba(7, 11, 20, 0.92)"
      c.lineWidth = 4
      c.strokeText(pop.text, pop.x, pop.y)
      c.fillStyle = pop.color
      c.fillText(pop.text, pop.x, pop.y)
      c.restore()
    }

    c.update()
  }
}
