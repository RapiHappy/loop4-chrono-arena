export type SfxId = "laser" | "pickup" | "ricochet" | "rewind" | "select" | "hit" | "paradox" | "tick"
const clips: Partial<Record<SfxId, Sound>> = {}
let unlocked = false
let loadingStarted = false
let webAudio: any = null
export const sfxEnabled = signal(true)
const synth: Record<SfxId, { start: number; end: number; duration: number; wave: string }> = {
  laser: { start: 760, end: 180, duration: 0.18, wave: "sawtooth" },
  pickup: { start: 520, end: 980, duration: 0.13, wave: "sine" },
  ricochet: { start: 480, end: 1450, duration: 0.11, wave: "triangle" },
  rewind: { start: 170, end: 720, duration: 0.32, wave: "sawtooth" },
  select: { start: 620, end: 880, duration: 0.07, wave: "sine" },
  hit: { start: 180, end: 62, duration: 0.16, wave: "square" },
  paradox: { start: 940, end: 230, duration: 0.28, wave: "triangle" },
  tick: { start: 420, end: 360, duration: 0.045, wave: "sine" },
}
export function unlockSfx(): void {
  if (unlocked) return
  unlocked = true
  const AudioContextCtor = (globalThis as any).AudioContext || (globalThis as any).webkitAudioContext
  if (typeof AudioContextCtor === "function") {
    try { webAudio = new AudioContextCtor(); void webAudio.resume() } catch { webAudio = null }
  }
  if (loadingStarted) return
  loadingStarted = true
  if (typeof Sound === "undefined" || typeof audio === "undefined" || !audio.supported) return
  const sources: Record<SfxId, string> = {
    laser: asset("../assets/sfx/laser.wav"), pickup: asset("../assets/sfx/pickup.wav"),
    ricochet: asset("../assets/sfx/ricochet.wav"), rewind: asset("../assets/sfx/rewind.wav"),
    select: asset("../assets/sfx/pickup.wav"), hit: asset("../assets/sfx/laser.wav"),
    paradox: asset("../assets/sfx/rewind.wav"), tick: asset("../assets/sfx/ricochet.wav"),
  }
  for (const key of Object.keys(sources) as SfxId[]) Sound.load(sources[key]).then(s => { clips[key] = s }).catch(() => {})
}
function playSynth(id: SfxId, volume: number): boolean {
  const ctx = webAudio
  if (!ctx || ctx.state === "closed") return false
  try {
    if (ctx.state === "suspended" && typeof ctx.resume === "function") void ctx.resume()
    const p = synth[id], osc = ctx.createOscillator(), gain = ctx.createGain(), now = ctx.currentTime
    osc.type = p.wave
    osc.frequency.setValueAtTime(p.start, now)
    osc.frequency.exponentialRampToValueAtTime(Math.max(35, p.end), now + p.duration)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume * 0.11), now + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + p.duration)
    osc.connect(gain); gain.connect(ctx.destination)
    osc.start(now); osc.stop(now + p.duration + 0.015)
    return true
  } catch { return false }
}
export function playSfx(id: SfxId, volume = 0.7): void {
  if (!unlocked || !sfxEnabled.peek()) return
  if (playSynth(id, volume)) return
  if (typeof audio === "undefined" || !audio.supported) return
  const clip = clips[id]
  if (!clip || !clip.ready) return
  try { audio.play(clip, { volume }) } catch {}
}
export function toggleSfx(): void { unlockSfx(); sfxEnabled.value = !sfxEnabled.peek() }
