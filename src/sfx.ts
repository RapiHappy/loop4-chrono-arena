export type SfxId = "laser" | "pickup" | "ricochet" | "rewind"

const clips: Partial<Record<SfxId, Sound>> = {}
let unlocked = false
let loadingStarted = false

export const sfxEnabled = signal(true)

export function unlockSfx(): void {
  if (unlocked) return
  unlocked = true
  if (loadingStarted) return
  loadingStarted = true
  if (typeof Sound === "undefined" || typeof audio === "undefined" || !audio.supported) return

  const sources: Record<SfxId, string> = {
    laser: asset("../assets/sfx/laser.wav"),
    pickup: asset("../assets/sfx/pickup.wav"),
    ricochet: asset("../assets/sfx/ricochet.wav"),
    rewind: asset("../assets/sfx/rewind.wav"),
  }

  for (const key of Object.keys(sources) as SfxId[]) {
    Sound.load(sources[key])
      .then((s) => {
        clips[key] = s
      })
      .catch(() => {})
  }
}

export function playSfx(id: SfxId, volume = 0.7): void {
  if (!unlocked || !sfxEnabled.peek()) return
  if (typeof audio === "undefined" || !audio.supported) return
  const clip = clips[id]
  if (!clip || !clip.ready) return
  try {
    audio.play(clip, { volume })
  } catch {}
}

export function toggleSfx(): void {
  unlockSfx()
  sfxEnabled.value = !sfxEnabled.peek()
}
