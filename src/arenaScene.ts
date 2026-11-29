import {
  ARENAS,
  BASE_H,
  DT,
  H,
  TOTAL_TICKS,
  TPS,
  UNIT_RADIUS,
  W,
  type ArenaId,
  type GameMode,
  type GamePhase,
  type Point,
  type Role,
  type SimEvent,
  type SimResult,
  type Team,
  type UnitPlan,
} from "./types"
import {
  clamp,
  dist,
  formatDiffSummary,
  generateSmartAIMove,
  getTutorialOpponentMove,
  getTutorialRequiredRole,
  getUnitMaxPathLen,
  getUnitSpeed,
  pathLength,
  pushOutOfObstacles,
  runSimulation,
  trimPathToMax,
} from "./sim"
import { ArenaRenderer, getHandlePos, type PopupMsg, type PulseRing, type SparkParticle } from "./renderer"
import { playSfx, sfxEnabled, toggleSfx, unlockSfx } from "./sfx"
import { recordAiWin, saveState } from "./storage"

const MAX_PARTICLES = 24
const MAX_RINGS = 6

export class ArenaSystem extends System<"arena", Scene2D> {
  static readonly aspect = "arena"

  readonly scoreBlue = signal(0)
  readonly scoreRed = signal(0)
  readonly round = signal(1)
  readonly maxRounds = signal(4)
  readonly phase = signal<GamePhase>("plan")
  readonly planningTeam = signal<Team>("blue")
  readonly selectedRole = signal<Role>("runner")
  readonly hasDraft = signal(false)
  readonly previewTick = signal(0)
  readonly energyPct = signal(100)
  readonly statusText = signal("Проведи линию от синей базы")
  readonly phaseBadge = signal("ПЛАН")
  readonly isTutorial = signal(false)
  readonly isPrologue = signal(false)

  readonly diffTitle = signal("")
  readonly diffDetails = signal("")
  readonly diffHasChanges = signal(false)
  readonly diffBannerVisible = signal(false)

  readonly curtainVisible = signal(false)
  readonly finalVisible = signal(false)
  readonly finalBadge = signal("ИТОГ ПЕТЛИ")
  readonly finalTitle = signal("ПОБЕДА!")
  readonly finalSub = signal("")
  readonly finalScoreText = signal("0 : 0")
  readonly finalParadoxText = signal("0")
  readonly finalDiffText = signal("")
  readonly finalOutcome = signal<"win" | "lose" | "draw">("win")
  readonly scoreBluePulse = signal(false)
  readonly scoreRedPulse = signal(false)
  readonly eventHighlight = signal(false)

  mode: GameMode = "ai"
  arenaId: ArenaId = "standard"
  blueOverclock = false
  bluePlans: UnitPlan[] = []
  redPlans: UnitPlan[] = []
  draftPlan: UnitPlan | null = null
  prevSim: SimResult | null = null
  replayPrevSim: SimResult | null = null
  currentSim: SimResult | null = null
  isReplayingFinal = false

  private isDrawing = false
  private isRotatingHandle = false
  private playTick = 0
  private hitStopFrames = 0
  private bulletTimeTicks = 0
  private bulletTimeAccumulator = 0
  private rewindProg = 0
  private triggeredEventIdx = 0
  private matchParadoxes = 0
  private animTime = 0
  private bluePulseTimer = 0
  private redPulseTimer = 0
  private eventHighlightTimer = 0
  private popups: PopupMsg[] = []
  private sparks: SparkParticle[] = Array.from({ length: MAX_PARTICLES }, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    size: 4,
    color: "#ffd166",
    life: 0,
  }))
  private rings: PulseRing[] = Array.from({ length: MAX_RINGS }, () => ({
    active: false,
    x: 0,
    y: 0,
    radius: 0,
    maxRadius: 36,
    color: "#ffd166",
    life: 0,
  }))

  private renderer = new ArenaRenderer()
  private arenaSprite!: Sprite
  private camZoom = 1
  private camX = 0
  private camY = 0
  private lastCamW = 0
  private lastCamH = 0
  private lastCamDiff = false

  private keyboardListener = (e: any) => {
    if (e.repeat || this.phase.peek() !== "plan" || this.finalVisible.peek() || this.curtainVisible.peek()) return
    const roles: Record<string, Role> = { Digit1: "runner", Digit2: "sniper", Digit3: "shield", Digit4: "eon" }
    const role = roles[e.code]
    if (role) { this.selectRole(role); return }
    if (e.code === "Space") { this.commitPlan(); return }
    if (e.code === "KeyR") { this.clearDraft(); return }
    if (this.draftPlan && (this.draftPlan.role === "sniper" || this.draftPlan.role === "shield")) {
      if (e.code === "KeyQ") this.draftPlan.angle -= Math.PI / 12
      else if (e.code === "KeyE") this.draftPlan.angle += Math.PI / 12
      else return
      this.renderFrame()
    }
  }

  private touchListener = (ev: TouchStartEvent<Node2D | null>) => {
    this.handleSceneTouchStart(ev)
  }

  protected onAttach(): void {
    this.arenaSprite = new Sprite({
      texture: this.renderer.canvas,
      size: [W, H],
      anchor: [0.5, 0.5],
      position: [0, 0],
    })
    this.scene.add(this.arenaSprite)
    this.scene.addEventListener("touchstart", this.touchListener)
    Input.on("keydown", this.keyboardListener)
    this.syncCamera(true)
    this.renderFrame()
  }

  protected onDetach(): void {
    this.scene.removeEventListener("touchstart", this.touchListener)
    Input.off("keydown", this.keyboardListener)
  }

  private syncCamera(force = false): void {
    const vw = device.width || 1280
    const vh = device.height || 800
    const diffVis = this.diffBannerVisible.peek()
    if (!force && vw === this.lastCamW && vh === this.lastCamH && diffVis === this.lastCamDiff) {
      return
    }
    this.lastCamW = vw
    this.lastCamH = vh
    this.lastCamDiff = diffVis

    const topReserve = diffVis ? 116 : 82
    const bottomReserve = 154
    const availW = Math.max(220, vw - 16)
    const availH = Math.max(220, vh - topReserve - bottomReserve)
    const zoom = clamp(Math.min(availW / W, availH / H), 0.35, 1.5)
    const centerOffsetY = (topReserve - bottomReserve) / 2
    this.camZoom = zoom
    this.camX = 0
    this.camY = centerOffsetY / zoom
    this.scene.camera.zoom = zoom
    this.scene.camera.position = [this.camX, this.camY]
  }

  private screenToCanvas(clientX: number, clientY: number): Point {
    const vw = device.width || 1280
    const vh = device.height || 800
    const wx = this.camX + (clientX - vw / 2) / this.camZoom
    const wy = this.camY + (vh / 2 - clientY) / this.camZoom
    return {
      x: clamp(wx + W / 2, 8, W - 8),
      y: clamp(H / 2 - wy, 8, H - 8),
    }
  }

  private isInTeamBase(y: number, team: Team): boolean {
    return team === "blue" ? y >= H - BASE_H - 18 : y <= BASE_H + 18
  }

  private updateEnergy(): void {
    if (!this.draftPlan || this.draftPlan.path.length === 0) {
      this.energyPct.value = 100
      return
    }
    const maxL = getUnitMaxPathLen(this.draftPlan.role, this.planningTeam.peek(), this.blueOverclock) || 1
    const used = pathLength(this.draftPlan.path)
    this.energyPct.value = clamp(Math.round(((maxL - used) / maxL) * 100), 0, 100)
  }

  private addPopup(text: string, x: number, y: number, color: string): void {
    if (!text) return
    this.popups.push({
      text,
      x: clamp(x, 95, W - 95),
      y: clamp(y, 40, H - 40),
      color,
      life: 1.0,
    })
  }

  private spawnSparks(x: number, y: number, color: string, count = 6): void {
    let spawned = 0
    for (let i = 0; i < this.sparks.length && spawned < count; i++) {
      const sp = this.sparks[i]
      if (sp.active) continue
      const ang = (Math.PI * 2 * spawned) / count + ((spawned % 2) * 0.25 - 0.12)
      const spd = 85 + (spawned % 3) * 45
      sp.active = true
      sp.x = x
      sp.y = y
      sp.vx = Math.cos(ang) * spd
      sp.vy = Math.sin(ang) * spd
      sp.size = 4 + (spawned % 3)
      sp.color = color
      sp.life = 1.0
      spawned++
    }
  }

  private spawnRing(x: number, y: number, color: string, maxRadius = 38): void {
    for (let i = 0; i < this.rings.length; i++) {
      const rg = this.rings[i]
      if (rg.active) continue
      rg.active = true
      rg.x = x
      rg.y = y
      rg.radius = 10
      rg.maxRadius = maxRadius
      rg.color = color
      rg.life = 1.0
      return
    }
  }

  private clearEffects(): void {
    this.popups = []
    for (const sp of this.sparks) sp.active = false
    for (const rg of this.rings) rg.active = false
    this.bluePulseTimer = 0
    this.redPulseTimer = 0
    this.eventHighlightTimer = 0
    this.scoreBluePulse.value = false
    this.scoreRedPulse.value = false
    this.eventHighlight.value = false
  }

  private handleSceneTouchStart(ev: TouchStartEvent<Node2D | null>): void {
    unlockSfx()
    if(this.phase.peek()!=="plan"||this.curtainVisible.peek()||this.finalVisible.peek())return
    const pos=this.screenToCanvas(ev.clientX,ev.clientY),team=this.planningTeam.peek(),plan=this.draftPlan
    const baseHit=team==="blue"?pos.y>=H-BASE_H-24:pos.y<=BASE_H+24
    // Give base-start priority; only non-base touches can grab the rotation handle.
    if(!baseHit&&plan&&(plan.role==="sniper"||plan.role==="shield")){
      const h=getHandlePos(plan)
      if(h&&(dist(pos.x,pos.y,h.hx,h.hy)<=42||dist(pos.x,pos.y,h.cx,h.cy)<=36)){
        this.isRotatingHandle=true
        const update=(p:Point)=>{const end=plan.path[plan.path.length-1];plan.angle=Math.atan2(p.y-end.y,p.x-end.x);this.renderFrame()}
        update(pos)
        ev.track({onMove:(m)=>{if(this.isRotatingHandle&&this.draftPlan===plan)update(this.screenToCanvas(m.clientX,m.clientY))},onEnd:()=>{this.isRotatingHandle=false},onCancel:()=>{this.isRotatingHandle=false}})
        return
      }
    }
    if(!baseHit){this.addPopup(plan?"Поверни ↻ или начни маршрут из своей базы":"Начни свайп из своей базы",W/2,team==="red"?BASE_H+30:H-BASE_H-24,"#ffd166");return}
    const startY=team==="blue"?clamp(pos.y,H-BASE_H+12,H-20):clamp(pos.y,20,BASE_H-12)
    const role=this.selectedRole.peek(),startPt:Point={x:clamp(pos.x,26,W-26),y:startY}
    this.draftPlan={role,path:[startPt],angle:role==="shield"?0:team==="blue"?-Math.PI/2:Math.PI/2}
    this.isDrawing=true;this.isRotatingHandle=false;this.hasDraft.value=true;this.previewTick.value=0;this.updateEnergy();playSfx("select",0.18)
    ev.track({onMove:(m)=>{
      if(!this.isDrawing||!this.draftPlan)return
      const p=this.screenToCanvas(m.clientX,m.clientY),pts=this.draftPlan.path,last=pts[pts.length-1]
      const next=pushOutOfObstacles(p.x,p.y,UNIT_RADIUS+2,this.arenaId),step=dist(last.x,last.y,next.x,next.y)
      if(step<5)return
      const used=pathLength(pts),max=getUnitMaxPathLen(this.draftPlan.role,team,this.blueOverclock),remaining=max-used
      if(remaining<2)return
      let target=next
      if(step>remaining){const t=remaining/step;target=pushOutOfObstacles(last.x+(next.x-last.x)*t,last.y+(next.y-last.y)*t,UNIT_RADIUS+2,this.arenaId)}
      const added=dist(last.x,last.y,target.x,target.y);if(added<2)return
      pts.push(target);const length=Math.min(max,used+added)
      this.previewTick.value=Math.round(clamp(length/getUnitSpeed(this.draftPlan.role,team,this.blueOverclock),0,4)*TPS)
      this.updateEnergy();this.renderFrame()
    },onEnd:()=>{this.isDrawing=false;this.renderFrame()},onCancel:()=>{this.isDrawing=false;this.renderFrame()}})
  }

  startMatch(mode: GameMode): void {
    const saved = saveState.peek()
    this.mode = mode
    this.arenaId = mode === "tutorial" || mode === "prologue" ? "standard" : saved.selectedArena
    this.blueOverclock = mode === "ai" && saved.unlockedOverclock && saved.overclockEnabled
    this.isTutorial.value = mode === "tutorial"
    this.isPrologue.value = mode === "prologue"
    this.round.value = 1
    this.maxRounds.value = mode === "tutorial" ? 3 : mode === "prologue" ? 1 : 4
    this.bluePlans = []
    this.redPlans = []
    this.prevSim = null
    this.replayPrevSim = null
    this.currentSim = null
    this.draftPlan = null
    this.isDrawing = false
    this.isRotatingHandle = false
    this.isReplayingFinal = false
    this.matchParadoxes = 0
    this.playTick = 0
    this.triggeredEventIdx = 0
    this.hitStopFrames = 0
    this.rewindProg = 0
    this.previewTick.value = 0
    this.scoreBlue.value = 0
    this.scoreRed.value = 0
    this.energyPct.value = 100
    this.bulletTimeTicks = 0
    this.bulletTimeAccumulator = 0
    this.clearEffects()
    this.curtainVisible.value = false
    this.finalVisible.value = false
    this.diffBannerVisible.value = false
    this.finalDiffText.value = ""
    if (mode === "tutorial") this.selectedRole.value = "runner"
    console.log(`[LOOP4] startMatch mode=${mode} arena=${this.arenaId} overclock=${this.blueOverclock}`)
    if (mode === "prologue") {
      this.selectedRole.value = "shield"
      this.phaseBadge.value = "ПРОЛОГ"
      this.statusText.value = "Свайпни Щит от нижней базы к лучу (примерно y=330); горизонтальное зеркало вернёт выстрел"
      this.bluePlans = [{ role: "runner", path: [{ x: 300, y: 530 }, { x: 300, y: 420 }], angle: -Math.PI / 2 }]
      this.redPlans = [{ role: "sniper", path: [{ x: 300, y: 50 }, { x: 300, y: 225 }], angle: Math.PI / 2 }]
      this.enterPlanPhase("blue")
      return
    }
    this.enterPlanPhase("blue")
  }

  enterPlanPhase(team: Team): void {
    this.phase.value = "plan"
    this.planningTeam.value = team
    this.draftPlan = null
    this.hasDraft.value = false
    this.isDrawing = false
    this.isRotatingHandle = false
    this.previewTick.value = 0
    this.updateEnergy()

    const isRed = team === "red"
    if (this.mode === "tutorial") {
      this.selectedRole.value = getTutorialRequiredRole(this.round.peek())
      this.phaseBadge.value = "УРОК"
      const hints: Record<number, string> = {
        1: "Шаг 1/3: Проведи Бегуна к центральному ядру",
        2: "Шаг 2/3: Выйди Снайпером и сбей красного Бегуна",
        3: "Шаг 3/3: Поставь Щит перед лучом и спаси Бегуна #1!",
      }
      this.statusText.value = hints[this.round.peek()] || "Заверши шаг обучения"
    } else {
      this.phaseBadge.value = isRed ? "ПЛАН: КРС" : "ПЛАН: СИН"
      if (this.mode === "pvp") {
        this.statusText.value = isRed
          ? "Ход Красных: проведи путь от верхней базы"
          : "Ход Синих: проведи путь от нижней базы"
      } else {
        this.statusText.value =
          this.round.peek() === 1
            ? `${ARENAS[this.arenaId].name}: проведи линию от синей базы`
            : `Петля ${this.round.peek()}: призраки двигаются с временем!`
      }
    }

    if (this.prevSim) {
      this.scoreBlue.value = this.prevSim.scores.blue
      this.scoreRed.value = this.prevSim.scores.red
    } else {
      this.scoreBlue.value = 0
      this.scoreRed.value = 0
    }
  }

  selectRole(role: Role): void {
    if (this.phase.peek() !== "plan") return
    this.selectedRole.value = role
    playSfx("select", 0.32)
    if (this.draftPlan) {
      const team = this.planningTeam.peek()
      this.draftPlan.role = role
      this.draftPlan.path = trimPathToMax(this.draftPlan.path, role, team, this.blueOverclock)
      this.draftPlan.angle =
        role === "shield" ? 0 : team === "blue" ? -Math.PI / 2 : Math.PI / 2
      const unitSpd = getUnitSpeed(role, team, this.blueOverclock)
      const tSec = clamp(pathLength(this.draftPlan.path) / unitSpd, 0, 4.0)
      this.previewTick.value = Math.round(tSec * TPS)
      this.updateEnergy()
    }
  }

  clearDraft(): void {
    if (this.phase.peek() !== "plan") return
    this.draftPlan = null
    this.hasDraft.value = false
    this.isDrawing = false
    this.isRotatingHandle = false
    this.previewTick.value = 0
    this.updateEnergy()
  }

  stepPreviewTime(deltaTicks: number): void {
    if (this.phase.peek() !== "plan") return
    this.previewTick.value = clamp(this.previewTick.peek() + deltaTicks, 0, TOTAL_TICKS)
  }

  setPreviewTimeRatio(ratio: number): void {
    if (this.phase.peek() !== "plan") return
    this.previewTick.value = clamp(Math.round(ratio * TOTAL_TICKS), 0, TOTAL_TICKS)
  }

  commitPlan(): void {
    if (this.phase.peek() !== "plan" || !this.draftPlan) return
    if (this.mode === "prologue") {
      this.bluePlans.push(this.draftPlan);this.draftPlan=null;this.hasDraft.value=false;this.startPlayback();return
    }
    if (this.mode === "pvp" && this.planningTeam.peek() === "blue") {
      this.bluePlans.push(this.draftPlan)
      this.draftPlan = null
      this.hasDraft.value = false
      this.curtainVisible.value = true
      return
    }

    if (this.mode === "pvp" && this.planningTeam.peek() === "red") {
      this.redPlans.push(this.draftPlan)
    } else {
      this.bluePlans.push(this.draftPlan)
      const redMove =
        this.mode === "tutorial"
          ? getTutorialOpponentMove(this.round.peek())
          : generateSmartAIMove(this.round.peek(), this.bluePlans, this.redPlans, this.prevSim, {
              arenaId: this.arenaId,
              blueOverclock: this.blueOverclock,
            })
      this.redPlans.push(redMove)
    }

    this.draftPlan = null
    this.hasDraft.value = false
    this.startPlayback()
  }

  confirmPvpCurtain(): void {
    this.curtainVisible.value = false
    this.enterPlanPhase("red")
  }

  startPlayback(): void {
    this.phase.value = "play"
    if (!this.isReplayingFinal) {
      this.replayPrevSim = this.prevSim
    }
    const baseline = this.isReplayingFinal ? this.replayPrevSim : this.prevSim
    this.currentSim = runSimulation(this.bluePlans, this.redPlans, baseline, {
      arenaId: this.arenaId,
      blueOverclock: this.blueOverclock,
    })
    this.playTick = 0
    this.triggeredEventIdx = 0
    this.hitStopFrames = 0
    this.bulletTimeTicks = 0
    this.bulletTimeAccumulator = 0
    this.clearEffects()

    if (!this.isReplayingFinal) {
      this.matchParadoxes += this.currentSim.stats.paradoxCount
    }

    this.diffBannerVisible.value = false
    this.phaseBadge.value = "БОЙ"
    this.statusText.value = `Симуляция петли #${this.round.peek()} (4.0с)...`
    console.log(`[LOOP4] playStart round=${this.round.peek()} replay=${this.isReplayingFinal}`)
  }

  replayFinal(): void {
    this.finalVisible.value = false
    this.isReplayingFinal = true
    this.startPlayback()
  }

  private processPlaybackEvents(evs: SimEvent[], upToTick: number): void {
    while (this.triggeredEventIdx < evs.length && evs[this.triggeredEventIdx].tick <= upToTick) {
      const ev = evs[this.triggeredEventIdx++]
      if (ev.type === "laser") {
        playSfx("laser", 0.65)
      } else if (ev.type === "ricochet") {
        playSfx("ricochet", 0.72)
        this.spawnSparks(ev.x, ev.y, "#2ee59d", 6)
        this.eventHighlightTimer = 0.5
        this.eventHighlight.value = true
      } else if (ev.type === "kill") {
        playSfx("hit", 0.72)
        this.hitStopFrames = 3
        this.spawnSparks(ev.x, ev.y, ev.color, 8)
      } else if (ev.type === "ram") {
        playSfx("ram", 0.72)
        this.hitStopFrames = 3
        this.spawnSparks(ev.x, ev.y, "#ffd166", 7)
      } else if (ev.type === "pickup" || ev.type === "deliver") {
        playSfx(ev.type === "deliver" ? "deliver" : "pickup", 0.72)
        this.spawnRing(ev.x, ev.y, "#ffd166", ev.type === "deliver" ? 46 : 32)
        this.eventHighlightTimer = 0.45
        this.eventHighlight.value = true
      } else if (ev.type === "paradox") {
        playSfx("paradox", 0.68)
        this.bulletTimeTicks = 21
        this.bulletTimeAccumulator = 0
        this.spawnRing(ev.x, ev.y, "#a855f7", 72)
        this.spawnSparks(ev.x, ev.y, "#ffd166", 12)
        this.addPopup("▸ ТАЙМЛАЙН ПЕРЕПИСАН!", ev.x, ev.y - 36, "#ffd166")
        this.eventHighlightTimer = 1.2
        this.eventHighlight.value = true
      } else if (ev.type === "portal") {
        this.spawnRing(ev.x, ev.y, "#a855f7", 48)
        this.spawnSparks(ev.x, ev.y, "#c084fc", 8)
        this.eventHighlightTimer = 0.55
        this.eventHighlight.value = true
        console.log("[LOOP4] portal event")
      }
      if (ev.text) {
        this.addPopup(ev.text, ev.x, ev.y - 14, ev.color)
      }
    }
  }

  private updateDiffBanner(diff: SimResult["timelineDiff"]): void {
    const summary = formatDiffSummary(diff, this.mode)
    if (!summary) {
      this.diffBannerVisible.value = false
      this.diffTitle.value = ""
      this.diffDetails.value = ""
      this.diffHasChanges.value = false
      return
    }
    this.diffTitle.value = summary.title
    this.diffDetails.value = summary.details
    this.diffHasChanges.value = summary.hasChanges
    this.diffBannerVisible.value = true
  }

  private finishPlayback(): void {
    if (!this.currentSim) return
    if (this.isReplayingFinal) {
      this.isReplayingFinal = false
      this.phase.value = "final"
      this.updateDiffBanner(this.currentSim.timelineDiff)
      this.finalVisible.value = true
      return
    }

    if (this.mode === "prologue") {
      const clone=this.currentSim.finalUnits.find(u=>u.id==="b0"),sniper=this.currentSim.finalUnits.find(u=>u.id==="r0")
      const rescued=!!clone?.alive&&!!sniper&&!sniper.alive
      this.phase.value="final";this.phaseBadge.value=rescued?"КЛОН СПАСЁН":"ПРОЛОГ НЕ ПРОЙДЕН"
      this.statusText.value=rescued?"Луч отражён в красного Снайпера":"Поставь Щит на пути луча и поверни зеркало горизонтально"
      this.finalOutcome.value=rescued?"win":"lose";this.finalBadge.value=rescued?"ПРОЛОГ • УСПЕХ":"ПРОЛОГ • ПОПРОБУЙ ЕЩЁ"
      this.finalTitle.value=rescued?"▸ ХРОНОЛОГИЯ ИЗМЕНЕНА":"▸ КЛОН ПОГИБ"
      this.finalSub.value=rescued?"Ты одним свайпом спас клона и уничтожил Снайпера. Теперь обычная арена.":"Проведи Щит от нижней базы к линии луча (примерно y=330) и оставь зеркало горизонтальным. Бегун проходит ядро на y=470 и остаётся за Щитом; выстрел Снайпера — около 1.80с."
      this.finalScoreText.value=rescued?"+1":"0";this.finalParadoxText.value=rescued?"СПАСЁН":"1.80с"
      this.finalDiffText.value="Бегун движется к ядру • Снайпер выстреливает на 1.80с • Щит отражает луч"
      this.finalVisible.value=true;return
    }
    const sc = this.currentSim.scores
    if (this.mode === "tutorial") {
      const r = this.round.peek()
      if (r === 1 && (this.bluePlans[0]?.role !== "runner" || sc.blue < 1)) {
        this.bluePlans.pop()
        this.redPlans.pop()
        this.prevSim = null
        this.addPopup("Проведи Бегуна к золотому ядру!", W / 2, H / 2, "#ffd166")
        console.log("[LOOP4] tutorialRetry step=1")
        this.enterPlanPhase("blue")
        return
      }
      if (r === 2) {
        const b1 = this.currentSim.finalUnits.find((u) => u.id === "b1")
        const r0 = this.currentSim.finalUnits.find((u) => u.id === "r0")
        if (!b1 || b1.role !== "sniper" || !b1.fired || (r0 && r0.alive)) {
          this.bluePlans.pop()
          this.redPlans.pop()
          this.prevSim = this.replayPrevSim
          this.addPopup("Выбери Снайпера и сбей врага справа!", W / 2, H / 2, "#ffd166")
          console.log("[LOOP4] tutorialRetry step=2")
          this.enterPlanPhase("blue")
          return
        }
      }
      if (r === 3) {
        const b0 = this.currentSim.finalUnits.find((u) => u.id === "b0")
        const b2 = this.currentSim.finalUnits.find((u) => u.id === "b2")
        const hasRicochet = this.currentSim.events.some((e) => e.type === "ricochet")
        if (!b2 || b2.role !== "shield" || !hasRicochet || !b0 || !b0.alive) {
          this.bluePlans.pop()
          this.redPlans.pop()
          this.prevSim = this.replayPrevSim
          this.addPopup("Поставь Щит в круг перед лучом!", W / 2, H / 2, "#ffd166")
          console.log("[LOOP4] tutorialRetry step=3")
          this.enterPlanPhase("blue")
          return
        }
      }
    }

    this.prevSim = this.currentSim
    this.updateDiffBanner(this.currentSim.timelineDiff)
    this.scoreBlue.value = sc.blue
    this.scoreRed.value = sc.red
    console.log(`[LOOP4] roundEnd round=${this.round.peek()} score=${sc.blue}:${sc.red}`)

    if (this.round.peek() >= this.maxRounds.peek()) {
      if (this.mode !== "tutorial" && this.round.peek() === 4 && sc.blue === sc.red && sc.blueAlive === sc.redAlive) {
        this.maxRounds.value = 5
        this.addPopup("▸ НИЧЬЯ — ОВЕРТАЙМ!", W / 2, H / 2, "#ffd166")
        this.startRewind()
        return
      }
      this.showFinalScreen()
    } else {
      this.startRewind()
    }
  }

  private startRewind(): void {
    this.phase.value = "rewind"
    this.rewindProg = 0
    this.phaseBadge.value = "ОТМОТКА"
    this.statusText.value = "◄◄ Перемотка времени к 0.0с..."
    playSfx("rewind", 0.65)
  }

  private advanceToNextRound(): void {
    playSfx("rewind", 0.45)
    this.round.value = this.round.peek() + 1
    this.enterPlanPhase("blue")
  }

  private showFinalScreen(): void {
    if (!this.currentSim) return
    this.phase.value = "final"
    this.phaseBadge.value = "ФИНАЛ"
    const sc = this.currentSim.scores
    let winner: Team | "draw" = "draw"
    if (sc.blue > sc.red) winner = "blue"
    else if (sc.red > sc.blue) winner = "red"
    else if (sc.blueAlive > sc.redAlive) winner = "blue"
    else if (sc.redAlive > sc.blueAlive) winner = "red"

    if (this.mode === "tutorial") {
      this.finalOutcome.value = "win"
      this.finalBadge.value = "ОБУЧЕНИЕ ПРОЙДЕНО"
      this.finalTitle.value = "▸ ТЫ ОСВОИЛ ХРОНО-АРЕНУ!"
      this.finalSub.value = "Бегун забирает ядра, Снайпер сбивает цели, Щит отражает лазер и меняет прошлое!"
    } else if (this.mode === "pvp") {
      this.finalOutcome.value = winner === "draw" ? "draw" : "win"
      this.finalBadge.value = "ДУЭЛЬ ЗАВЕРШЕНА"
      this.finalTitle.value =
        winner === "blue" ? "▸ ПОБЕДА СИНИХ!" : winner === "red" ? "▸ ПОБЕДА КРАСНЫХ!" : "▸ НИЧЬЯ!"
      this.finalSub.value = `Выжило роботов: Синие ${sc.blueAlive} — Красные ${sc.redAlive}`
    } else {
      const won = winner === "blue"
      this.finalOutcome.value = won ? "win" : winner === "draw" ? "draw" : "lose"
      this.finalBadge.value = won ? "ХРОНО-ПОБЕДА" : winner === "draw" ? "РАВЕНСТВО" : "ПОРАЖЕНИЕ"
      this.finalTitle.value = won ? "▸ ТЫ ПЕРЕИГРАЛ ВРЕМЯ!" : winner === "draw" ? "▸ БОЕВАЯ НИЧЬЯ" : "▸ ПЕТЛЯ ПРОИГРАНА"
      let sub = `Выжило роботов: Ты ${sc.blueAlive} — Соперник ${sc.redAlive}`
      if (won) {
        const unlockedNow = recordAiWin()
        if (unlockedNow) {
          sub += "\n▸ Открыта способность ФОРСАЖ (+15% скорость Бегуна)!"
          console.log("[LOOP4] abilityUnlocked=overclock")
        }
      }
      this.finalSub.value = sub
    }

    this.finalScoreText.value = `${sc.blue} : ${sc.red}`
    this.finalParadoxText.value = String(this.matchParadoxes)
    const sum = formatDiffSummary(this.currentSim.timelineDiff, this.mode)
    this.finalDiffText.value = sum ? (sum.details ? `${sum.title}\n${sum.details}` : sum.title) : ""
    this.finalVisible.value = true
    console.log(`[LOOP4] matchEnd winner=${winner} score=${sc.blue}:${sc.red}`)
  }

  protected updateFixed(_dt: number): void {
    if (
      this.phase.peek() === "plan" &&
      this.draftPlan &&
      (this.draftPlan.role === "sniper" || this.draftPlan.role === "shield") &&
      !Input.mouse.onUI
    ) {
      const wheel = Input.mouse.wheel.y
      if (wheel) { this.draftPlan.angle += wheel * 0.12; this.renderFrame() }
    }
    const p = this.phase.peek()
    if (p === "play" && this.currentSim) {
      if (this.bulletTimeTicks > 0) {
        this.bulletTimeAccumulator++
        if (this.bulletTimeAccumulator < 4) return
        this.bulletTimeAccumulator = 0
        this.bulletTimeTicks--
      }
      if (this.hitStopFrames > 0) {
        this.hitStopFrames--
      } else if (this.playTick < TOTAL_TICKS) {
        this.processPlaybackEvents(this.currentSim.events, this.playTick)
        this.playTick++
        if (this.playTick > 0 && this.playTick < TOTAL_TICKS && this.playTick % TPS === 0) playSfx("tick", 0.14)
        const f = this.currentSim.frames[clamp(this.playTick, 0, TOTAL_TICKS)]
        let bLive = 0
        let rLive = 0
        for (const c of f.cores) {
          if (c.deliveredBy === "blue") bLive += 2
          else if (c.deliveredBy === "red") rLive += 2
          else if (c.carrierId) {
            const u = f.units.find((x) => x.id === c.carrierId)
            if (u && u.alive) {
              if (u.team === "blue") bLive++
              else rLive++
            }
          }
        }
        if (bLive > this.scoreBlue.peek()) {
          this.bluePulseTimer = 0.35
          this.scoreBluePulse.value = true
        }
        if (rLive > this.scoreRed.peek()) {
          this.redPulseTimer = 0.35
          this.scoreRedPulse.value = true
        }
        this.scoreBlue.value = bLive
        this.scoreRed.value = rLive
      }
      if (this.playTick >= TOTAL_TICKS) {
        this.processPlaybackEvents(this.currentSim.events, TOTAL_TICKS)
        this.finishPlayback()
      }
    } else if (p === "rewind" && this.currentSim) {
      this.rewindProg = Math.min(1, this.rewindProg + 0.026)
      if (this.rewindProg >= 1) {
        this.advanceToNextRound()
      }
    }
  }

  protected update(dt: number): void {
    this.animTime += dt
    if (this.bluePulseTimer > 0) {
      this.bluePulseTimer -= dt
      if (this.bluePulseTimer <= 0) this.scoreBluePulse.value = false
    }
    if (this.redPulseTimer > 0) {
      this.redPulseTimer -= dt
      if (this.redPulseTimer <= 0) this.scoreRedPulse.value = false
    }
    if (this.eventHighlightTimer > 0) {
      this.eventHighlightTimer -= dt
      if (this.eventHighlightTimer <= 0) this.eventHighlight.value = false
    }
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i]
      pop.y -= 42 * dt
      pop.life -= 0.95 * dt
      if (pop.life <= 0) this.popups.splice(i, 1)
    }
    for (const sp of this.sparks) {
      if (!sp.active) continue
      sp.x += sp.vx * dt
      sp.y += sp.vy * dt
      sp.vx *= 0.92
      sp.vy *= 0.92
      sp.life -= 2.4 * dt
      if (sp.life <= 0) sp.active = false
    }
    for (const rg of this.rings) {
      if (!rg.active) continue
      rg.life -= 2.1 * dt
      rg.radius = 10 + (1 - rg.life) * (rg.maxRadius - 10)
      if (rg.life <= 0) rg.active = false
    }
    this.syncCamera()
    this.renderFrame()
  }

  private renderFrame(): void {
    this.renderer.render({
      arenaId: this.arenaId,
      blueOverclock: this.blueOverclock,
      phase: this.phase.peek(),
      mode: this.mode,
      round: this.round.peek(),
      planningTeam: this.planningTeam.peek(),
      bluePlans: this.bluePlans,
      redPlans: this.redPlans,
      draftPlan: this.draftPlan,
      previewTick: this.previewTick.peek(),
      playTick: this.playTick,
      rewindProg: this.rewindProg,
      prevSim: this.prevSim,
      currentSim: this.currentSim,
      popups: this.popups,
      sparks: this.sparks,
      rings: this.rings,
      animTime: this.animTime,
    })
  }
}

export function createArenaScene(onBackToMenu: () => void): {
  scene: Scene2D
  system: ArenaSystem
} {
  const scene = new Scene2D({ background: "#070b14", filter: "linear" }).system(ArenaSystem)
  const sys = scene.arena

  const makeRoleBtn = (role: Role, symbol: string, label: string, hint: string, accent: string) =>
    UIButton(UIColumn(
      UIBox().style({ width: "100%", height: 3, backgroundColor: accent, marginBottom: 5 }),
      UIText(symbol).style({ color: accent, fontSize: 14, fontWeight: "bold", marginBottom: 1 }),
      UIText(label).style({ color: "#eef4ff", fontSize: 11, fontWeight: "bold" }),
      UIText(hint.split(" ")[0]).style({ color: "#94a3b8", fontSize: 9 }),
    ).style({ width: "100%", alignItems: "center" }))
      .named(`role-${role}`)
      .style({ flex: 1, backgroundColor: () => sys.selectedRole.value === role ? "rgba(255,255,255,0.09)" : "#0b1224", borderWidth: 1.5, borderColor: () => sys.selectedRole.value === role ? accent : "#273449", borderRadius: 8, paddingVertical: 6, paddingHorizontal: 4, alignItems: "center", justifyContent: "center" })
      .onClick(() => sys.selectRole(role))

  // Top HUD widget
  const topWidget = UIWidget(
    UIColumn(
      UIRow(
        UIRow(
          UIBox().style({ width: 10, height: 10, borderRadius: 5, backgroundColor: "#00f0ff", marginRight: 5 }),
          UIText(() => `${sys.scoreBlue.value}`).named("score-blue").style({
            color: () => (sys.scoreBluePulse.value ? "#ffd166" : "#00f0ff"),
            fontSize: () => (sys.scoreBluePulse.value ? 18 : 16),
            fontWeight: "bold",
          }),
          UIText(":").style({ color: "#8b9bb8", fontSize: 14, marginHorizontal: 5 }),
          UIText(() => `${sys.scoreRed.value}`).named("score-red").style({
            color: () => (sys.scoreRedPulse.value ? "#ffd166" : "#ff2e63"),
            fontSize: () => (sys.scoreRedPulse.value ? 18 : 16),
            fontWeight: "bold",
          }),
          UIBox().style({ width: 10, height: 10, borderRadius: 5, backgroundColor: "#ff2e63", marginLeft: 5 }),
        ).style({ alignItems: "center" }),
        UIText(() =>
          sys.isPrologue.value
            ? "ПРОЛОГ"
            : sys.isTutorial.value
              ? `ОБУЧЕНИЕ ${sys.round.value} / ${sys.maxRounds.value}`
              : sys.round.value > 4
                ? "▸ ОВЕРТАЙМ 5/5"
                : `РАУНД ${sys.round.value} / ${sys.maxRounds.value}`,
        )
          .named("round-pill")
          .style({
            color: "#ffd166",
            fontSize: 11,
            fontWeight: "bold",
            backgroundColor: "rgba(255,255,255,0.08)",
            borderRadius: 999,
            paddingVertical: 4,
            paddingHorizontal: 8,
          }),
        UIRow(
          UIButton(UIText(() => (sys.isPrologue.value ? "Пропустить пролог" : "Пропустить")).style({ color: "#b7ffdf", fontSize: 10, fontWeight: "bold" }))
            .named("btn-skip-tut")
            .style({
              display: () => (sys.isTutorial.value || sys.isPrologue.value ? "flex" : "none"),
              backgroundColor: "rgba(46,229,157,0.18)",
              borderWidth: 1,
              borderColor: "rgba(46,229,157,0.45)",
              borderRadius: 6,
              paddingVertical: 4,
              paddingHorizontal: 6,
              marginRight: 5,
            })
            .onClick(() => sys.startMatch("ai")),
          UIText(() => sys.phaseBadge.value)
            .named("phase-chip")
            .style({
              display: () => (sys.isTutorial.value || sys.isPrologue.value ? "none" : "flex"),
              color: "#00f0ff",
              fontSize: 10,
              fontWeight: "bold",
              backgroundColor: "rgba(0,240,255,0.14)",
              borderRadius: 6,
              paddingVertical: 4,
              paddingHorizontal: 7,
              marginRight: 5,
            }),
          UIButton(
            UIText(() => (sfxEnabled.value ? "SFX ON" : "SFX OFF")).style({
              color: () => (sfxEnabled.value ? "#00f0ff" : "#8b9bb8"),
              fontSize: 9,
              fontWeight: "bold",
            }),
          )
            .named("btn-sound")
            .style({
              height: 30,
              paddingHorizontal: 6,
              borderRadius: 8,
              backgroundColor: "rgba(255,255,255,0.08)",
              alignItems: "center",
              justifyContent: "center",
              marginRight: 5,
            })
            .onClick(toggleSfx),
          UIButton(UIText("≡").style({ color: "#eef4ff", fontSize: 16, fontWeight: "bold" }))
            .named("btn-menu")
            .style({
              width: 30,
              height: 30,
              borderRadius: 8,
              backgroundColor: "rgba(255,255,255,0.09)",
              alignItems: "center",
              justifyContent: "center",
            })
            .onClick(onBackToMenu),
        ).style({ alignItems: "center" }),
      ).style({
        width: "100%",
        maxWidth: 520,
        backgroundColor: "rgba(15, 22, 40, 0.92)",
        borderWidth: 1,
        borderColor: "rgba(0, 240, 255, 0.25)",
        borderRadius: 14,
        paddingVertical: 6,
        paddingHorizontal: 10,
        justifyContent: "space-between",
        alignItems: "center",
      }),
      UIText(() => sys.statusText.value)
        .named("status-banner")
        .style({
          color: () =>
            sys.eventHighlight.value
              ? "#ffd166"
              : sys.planningTeam.value === "red" && sys.phase.value === "plan"
                ? "#ff2e63"
                : "#00f0ff",
          fontSize: 12,
          fontWeight: "bold",
          marginTop: 4,
          textAlign: "center",
          pointerEvents: "none",
        }),
      UIColumn(
        UIText(() => sys.diffTitle.value).style({
          color: () => (sys.diffHasChanges.value ? "#e9d5ff" : "#8b9bb8"),
          fontSize: 11,
          fontWeight: "bold",
          textAlign: "center",
        }),
        UIText(() => sys.diffDetails.value).style({
          color: "#d6e2ff",
          fontSize: 10,
          textAlign: "center",
          display: () => (sys.diffDetails.value ? "flex" : "none"),
        }),
      )
        .named("diff-banner")
        .style({
          display: () => (sys.diffBannerVisible.value ? "flex" : "none"),
          width: "100%",
          maxWidth: 520,
          marginTop: 4,
          paddingVertical: 5,
          paddingHorizontal: 10,
          borderRadius: 10,
          backgroundColor: () => (sys.diffHasChanges.value ? "rgba(168,85,247,0.18)" : "rgba(255,255,255,0.05)"),
          borderWidth: 1,
          borderColor: () => (sys.diffHasChanges.value ? "rgba(168,85,247,0.48)" : "rgba(255,255,255,0.12)"),
          alignItems: "center",
          pointerEvents: "none",
        }),
    ).style({ width: "100%", alignItems: "center", pointerEvents: "none" }),
  ).style({ top: 34, left: 8, right: 8, alignItems: "center", pointerEvents: "none" })

  // Interactive scrub bar helper
  const updateScrubFromX = (clientX: number) => {
    const vw = device.width || 1280
    const panelW = Math.min(500, vw - 36)
    const barW = Math.max(120, panelW - 196)
    const barLeft = (vw - barW) / 2
    sys.setPreviewTimeRatio((clientX - barLeft) / barW)
  }

  // Bottom HUD controls widget
  const bottomWidget = UIWidget(
    UIColumn(
      UIRow(
        UIButton(UIText("-0.5с").style({ color: "#eef4ff", fontSize: 11, fontWeight: "bold" }))
          .named("scrub-back")
          .style({
            backgroundColor: "rgba(255,255,255,0.08)",
            borderRadius: 8,
            paddingVertical: 4,
            paddingHorizontal: 8,
          })
          .onClick(() => sys.stepPreviewTime(-30)),
        UIButton(
          UIBox(
            UIBox().style({
              height: "100%",
              width: () => `${Math.round((sys.previewTick.value / TOTAL_TICKS) * 100)}%`,
              backgroundColor: "#00f0ff",
              borderRadius: 4,
            }),
          ).style({
            width: "100%",
            height: 8,
            backgroundColor: "rgba(255,255,255,0.12)",
            borderRadius: 4,
          }),
        )
          .named("scrub-bar")
          .style({
            flex: 1,
            height: 20,
            marginHorizontal: 8,
            justifyContent: "center",
            alignItems: "center",
          })
          .onTouchStart((ev) => {
            updateScrubFromX(ev.clientX)
            ev.track({
              onMove: (m) => updateScrubFromX(m.clientX),
            })
          }),
        UIButton(UIText("+0.5с").style({ color: "#eef4ff", fontSize: 11, fontWeight: "bold" }))
          .named("scrub-fwd")
          .style({
            backgroundColor: "rgba(255,255,255,0.08)",
            borderRadius: 8,
            paddingVertical: 4,
            paddingHorizontal: 8,
          })
          .onClick(() => sys.stepPreviewTime(30)),
        UIText(() => `▸ ${(sys.previewTick.value / TPS).toFixed(1)}с`)
          .named("time-val")
          .style({ color: "#00f0ff", fontSize: 12, fontWeight: "bold", marginLeft: 8, width: 52, textAlign: "right" }),
      ).style({ width: "100%", alignItems: "center" }),
      UIRow(
        UIText(() => {
          const events = sys.prevSim?.events ?? []
          if (!events.length) return ""
          const labels: Record<string, string> = { laser: "▸ луч", ricochet: "▸ рикошет", kill: "▸ сбит", ram: "▸ таран", pickup: "✦ ядро", deliver: "◆ доставка", paradox: "▸ парадокс", portal: "▸ портал", charge: "▸ заряд" }
          return "▸ " + events.slice(0, 5).map(e => `${(e.tick / TPS).toFixed(1)}с ${labels[e.type] || e.type}`).join(" · ")
        }).style({ color: "#c4b5fd", fontSize: 9, textAlign: "center", width: "100%" }),
      ).style({ width: "100%", marginTop: 2, marginBottom: 2 }),
      UIRow(
        UIText(() => `// ЗАПАС ХОДА: ${sys.energyPct.value}%`).style({ color: "#8b9bb8", fontSize: 10, fontWeight: "bold" }),
      ).style({ width: "100%", justifyContent: "space-between", marginTop: 1, marginBottom: 3 }),
      UIRow(
        makeRoleBtn("runner", "▸", "Бегун", "Ядра + Таран", "#00e5ff"),
        UIBox().style({ width: 6 }),
        makeRoleBtn("sniper", "⌖", "Снайпер", "Рельсотрон", "#fb7185"),
        UIBox().style({ width: 6 }),
        makeRoleBtn("shield", "◈", "Щит", "Рикошет ×4", "#00f5a0"),
        UIBox().style({ width: 6 }),
        makeRoleBtn("eon", "◎", "Эон", "Купол 0.45×", "#a855f7"),
      ).style({ width: "100%" }),
      UIRow(
        UIButton(UIText("↺ СБРОС").style({ color: "#eef4ff", fontSize: 13, fontWeight: "bold" }))
          .named("btn-clear")
          .style({
            backgroundColor: "rgba(255,255,255,0.08)",
            borderWidth: 1,
            borderColor: "rgba(255,255,255,0.16)",
            borderRadius: 8,
            paddingVertical: 9,
            paddingHorizontal: 14,
            marginRight: 8,
          })
          .onClick(() => sys.clearDraft()),
        UIButton(
          UIText(() =>
            sys.mode === "pvp" && sys.planningTeam.value === "blue"
              ? "▸ ПОДТВЕРДИТЬ ХОД СИНИХ"
              : sys.hasDraft.value ? "▸ ЗАПУСК (4.0с)" : "НАРИСУЙ ПУТЬ НА АРЕНЕ",
          ).style({ color: () => sys.hasDraft.value && sys.phase.value === "plan" ? "#04101c" : "#94a3b8", fontSize: 12, fontWeight: "bold" }),
        )
          .named("btn-launch")
          .style({
            flex: 1,
            backgroundColor: () => (sys.hasDraft.value && sys.phase.value === "plan" ? "#00e5ff" : "#111b2b"),
            borderWidth: 1.5,
            borderColor: () => (sys.hasDraft.value && sys.phase.value === "plan" ? "#b8f7ff" : "#334155"),
            borderRadius: 8,
            paddingVertical: 9,
            paddingHorizontal: 12,
            alignItems: "center",
            justifyContent: "center",
          })
          .onClick(() => sys.commitPlan()),
      ).style({ width: "100%", marginTop: 5 }),
    ).style({
      width: "100%",
      maxWidth: 520,
      backgroundColor: "rgba(15, 22, 40, 0.94)",
      borderWidth: 1,
      borderColor: "rgba(0, 240, 255, 0.25)",
      borderRadius: 16,
      paddingVertical: 6,
      paddingHorizontal: 8,
    }),
  ).style({ bottom: 42, left: 8, right: 8, alignItems: "center" })

  // PvP Pass & Play Privacy Curtain Modal
  const curtainModal = UIWidget(
    UIColumn(
      UIText("ДУЭЛЬ 1 НА 1").style({
        color: "#ff2e63",
        fontSize: 11,
        fontWeight: "bold",
        marginBottom: 8,
      }),
      UIText("Ход Красных").style({ color: "#ff2e63", fontSize: 22, fontWeight: "bold", marginBottom: 8 }),
      UIText("Передай устройство второму игроку. Ход Синих скрыт до запуска петли.").style({
        color: "#8b9bb8",
        fontSize: 13,
        textAlign: "center",
        marginBottom: 16,
      }),
      UIButton(UIText("ГОТОВ ПЛАНИРОВАТЬ").style({ color: "#ffffff", fontSize: 14, fontWeight: "bold" }))
        .named("btn-curtain-ready")
        .style({
          width: "100%",
          backgroundColor: "#ff2e63",
          borderRadius: 12,
          paddingVertical: 12,
          alignItems: "center",
          justifyContent: "center",
        })
        .onClick(() => sys.confirmPvpCurtain()),
    ).style({
      width: "100%",
      maxWidth: 380,
      backgroundColor: "#0f1628",
      borderWidth: 1,
      borderColor: "rgba(255,46,99,0.4)",
      borderRadius: 18,
      padding: 20,
      alignItems: "center",
    }),
  )
    .named("curtain-modal")
    .style({
      inset: 0,
      overlayColor: "rgba(4, 7, 15, 0.88)",
      alignItems: "center",
      justifyContent: "center",
      padding: 16,
      display: () => (sys.curtainVisible.value ? "flex" : "none"),
    })

  // Final Result Modal
  const finalModal = UIWidget(
    UIColumn(
      UIText(() => sys.finalBadge.value).style({
        color: () =>
          sys.finalOutcome.value === "win" ? "#2ee59d" : sys.finalOutcome.value === "lose" ? "#ff2e63" : "#ffd166",
        fontSize: 11,
        fontWeight: "bold",
        marginBottom: 6,
      }),
      UIText(() => sys.finalTitle.value).style({ color: "#eef4ff", fontSize: 22, fontWeight: "bold", marginBottom: 6, textAlign: "center" }),
      UIText(() => sys.finalSub.value).style({ color: "#8b9bb8", fontSize: 13, textAlign: "center", marginBottom: 14 }),
      UIRow(
        UIColumn(
          UIText(() => sys.finalScoreText.value).style({ color: "#ffd166", fontSize: 20, fontWeight: "bold" }),
          UIText("Очки ядер").style({ color: "#8b9bb8", fontSize: 11 }),
        ).style({
          flex: 1,
          backgroundColor: "rgba(255,255,255,0.05)",
          borderRadius: 12,
          padding: 10,
          alignItems: "center",
          marginRight: 8,
        }),
        UIColumn(
          UIText(() => sys.finalParadoxText.value).style({ color: "#a855f7", fontSize: 20, fontWeight: "bold" }),
          UIText("▸ Парадоксы").style({ color: "#8b9bb8", fontSize: 11 }),
        ).style({
          flex: 1,
          backgroundColor: "rgba(255,255,255,0.05)",
          borderRadius: 12,
          padding: 10,
          alignItems: "center",
        }),
      ).style({ width: "100%", marginBottom: 12 }),
      UIText(() => sys.finalDiffText.value).style({
        display: () => (sys.finalDiffText.value ? "flex" : "none"),
        color: "#e9d5ff",
        fontSize: 11,
        textAlign: "center",
        backgroundColor: "rgba(168,85,247,0.16)",
        borderRadius: 10,
        padding: 8,
        marginBottom: 12,
        width: "100%",
      }),
      UIButton(UIText("▸ Пересмотреть финальный замес").style({ color: "#eef4ff", fontSize: 13, fontWeight: "bold" }))
        .named("btn-replay-final")
        .style({
          width: "100%",
          backgroundColor: "#16203a",
          borderWidth: 1,
          borderColor: "rgba(255,255,255,0.14)",
          borderRadius: 12,
          paddingVertical: 11,
          marginBottom: 8,
          alignItems: "center",
          justifyContent: "center",
        })
        .onClick(() => sys.replayFinal()),
      UIButton(
        UIText(() => (sys.mode === "prologue" ? (sys.finalOutcome.value === "win" ? "▸ В ОБЫЧНЫЙ БОЙ" : "↻ ПОВТОРИТЬ ПРОЛОГ") : sys.isTutorial.value ? "▸ В бой с ИИ" : "▸ Реванш")).style({
          color: "#03111c",
          fontSize: 14,
          fontWeight: "bold",
        }),
      )
        .named("btn-rematch")
        .style({
          width: "100%",
          backgroundColor: "#00d2ff",
          borderRadius: 12,
          paddingVertical: 12,
          marginBottom: 8,
          alignItems: "center",
          justifyContent: "center",
        })
        .onClick(() => sys.startMatch(sys.isTutorial.peek() ? "ai" : sys.mode === "prologue" ? (sys.finalOutcome.peek() === "win" ? "ai" : "prologue") : sys.mode)),
      UIButton(UIText("В главное меню").style({ color: "#eef4ff", fontSize: 13, fontWeight: "bold" }))
        .named("btn-final-menu")
        .style({
          width: "100%",
          backgroundColor: "#16203a",
          borderWidth: 1,
          borderColor: "rgba(255,255,255,0.14)",
          borderRadius: 12,
          paddingVertical: 11,
          alignItems: "center",
          justifyContent: "center",
        })
        .onClick(onBackToMenu),
    ).style({
      width: "100%",
      maxWidth: 400,
      backgroundColor: "#0f1628",
      borderWidth: 1.5,
      borderColor: () =>
        sys.finalOutcome.value === "win"
          ? "rgba(46,229,157,0.55)"
          : sys.finalOutcome.value === "lose"
            ? "rgba(255,46,99,0.55)"
            : "rgba(255,209,102,0.50)",
      borderRadius: 18,
      padding: 20,
      alignItems: "center",
    }),
  )
    .named("final-modal")
    .style({
      inset: 0,
      overlayColor: "rgba(4, 7, 15, 0.88)",
      alignItems: "center",
      justifyContent: "center",
      padding: 16,
      display: () => (sys.finalVisible.value ? "flex" : "none"),
    })

  scene.widgets(topWidget, bottomWidget, curtainModal, finalModal)
  return { scene, system: sys }
}
