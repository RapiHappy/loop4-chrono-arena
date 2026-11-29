import { createArenaScene } from "./src/arenaScene"
import { unlockSfx } from "./src/sfx"
import { loadProgress, saveState, setSelectedArena, toggleOverclock } from "./src/storage"
import { ARENAS, type ArenaId, type GameMode } from "./src/types"

loadProgress()

const showRules = signal(false)

let arenaHandle: ReturnType<typeof createArenaScene> | null = null

function openMenu(): void {
  startScreen.open()
}

function launchMatch(mode: GameMode): void {
  unlockSfx()
  if (!arenaHandle) {
    arenaHandle = createArenaScene(openMenu)
  }
  arenaHandle.scene.open()
  arenaHandle.system.startMatch(mode)
}

const rulesModal = UIWidget(
  UIColumn(
    UIText("LOOP 4 // КАК ИГРАТЬ").style({ color: "#eef4ff", fontSize: 20, fontWeight: "bold", marginBottom: 10 }),
    UIText(
      "• 4 раунда по 4 секунды: каждый раунд ты добавляешь 1 нового робота, а прошлые повторяют свои ходы.\n" +
        "• Призраки прошлых бойцов двигаются синхронно со свайпом и ползунком времени.\n" +
        "• Бегун: забирает ядра (+1 в руках, +2 на базе) и таранит Снайперов и Щиты.\n" +
        "• Снайпер: заряжается 0.4с и бьёт лазером — сбивает врагов и союзников.\n" +
        "• Щит: отражает лазеры до 4 раз — поверни угол зеркала для рикошета.\n" +
        "• Эон: ставит хроно-сферу, замедляя движение (0.45×) и заряд Снайпера (0.5×).\n" +
        "• Перепиши прошлое: спаси своего Бегуна или сорви выстрел врага!",
    ).style({ color: "#d6e2ff", fontSize: 13, lineHeight: 19, marginBottom: 16 }),
    UIButton(UIText("ПОНЯТНО // В БОЙ").style({ color: "#04101c", fontSize: 14, fontWeight: "bold" }))
      .named("btn-close-rules")
      .style({ width: "100%", backgroundColor: "#00e5ff", borderRadius: 8, paddingVertical: 12, alignItems: "center", justifyContent: "center" })
      .onClick(() => { showRules.value = false }),
  ).style({ width: "100%", maxWidth: 400, backgroundColor: "#0b1220", borderWidth: 1, borderColor: "rgba(0,229,255,0.42)", borderRadius: 10, padding: 20 }),
)
  .named("rules-modal")
  .style({ inset: 0, overlayColor: "rgba(4,7,15,0.88)", alignItems: "center", justifyContent: "center", padding: 16, display: () => (showRules.value ? "flex" : "none") })

const menuArenaCard = (id: ArenaId, number: string, label: string, feature: string, color: string) =>
  UIButton(UIColumn(
    UIBox().style({ width: "100%", height: 4, backgroundColor: color, marginBottom: 9 }),
    UIText(number + " // " + label).style({ color: "#f4f7ff", fontSize: 12, fontWeight: "bold", textAlign: "center" }),
    UIText(feature).style({ color: "#9aa9bd", fontSize: 10, textAlign: "center", marginTop: 6 }),
    UIText(() => saveState.value.selectedArena === id ? "● ВЫБРАНА" : "ВЫБРАТЬ").style({ color: () => saveState.value.selectedArena === id ? color : "#64748b", fontSize: 9, fontWeight: "bold", marginTop: 7 }),
  ).style({ width: "100%", alignItems: "center", justifyContent: "center" }))
    .named("menu-arena-" + id)
    .style({ flex: 1, paddingVertical: 16, paddingVertical: 10, paddingHorizontal: 5, backgroundColor: () => saveState.value.selectedArena === id ? "rgba(255,255,255,0.08)" : "#0a101b", borderWidth: 1.5, borderColor: () => saveState.value.selectedArena === id ? color : "#273449", borderRadius: 8, alignItems: "center", justifyContent: "center" })
    .onClick(() => { unlockSfx(); setSelectedArena(id) })

const squadCard = (num: string, name: string, role: string, color: string) =>
  UIColumn(
    UIBox().style({ width: 3, height: "100%", backgroundColor: color, marginRight: 9 }),
    UIColumn(
      UIText(num + " // " + name).style({ color: "#eef4ff", fontSize: 11, fontWeight: "bold" }),
      UIText(role).style({ color: "#94a3b8", fontSize: 10, marginTop: 4 }),
    ).style({ flex: 1, justifyContent: "center" }),
  ).style({ flex: 1, paddingVertical: 9, backgroundColor: "#0b1220", borderWidth: 1, borderColor: "#202d40", borderRadius: 7, padding: 8, alignItems: "center" })

const startScreen = UIScreen(
  UIScrollable(
    UIColumn(
      UIText("CHRONO-ARENA // v1.0").style({ color: "#00f5a0", fontSize: 10, fontWeight: "bold", textAlign: "center", marginBottom: 5 }),
      UIText("LOOP 4").style({ color: "#f8fafc", fontSize: 36, fontWeight: "bold", textAlign: "center", marginBottom: 2 }),
      UIText("ПЕРЕПИШИ ПРОШЛОЕ. СПАСИ КОМАНДУ.").style({ color: "#9aa9bd", fontSize: 10, fontWeight: "bold", textAlign: "center", marginBottom: 14 }),
      UIRow(menuArenaCard("prism", "01", "ПРИЗМА", "Зеркала ×4", "#00f5a0"), UIBox().style({ width: 6 }), menuArenaCard("reactor", "02", "РЕАКТОР", "Барьер 1.5с", "#f59e0b"), UIBox().style({ width: 6 }), menuArenaCard("rift", "03", "РАЗЛОМ", "Порталы", "#a855f7")).style({ width: "100%", marginBottom: 12 }),
      UIButton(UIText("▸ НАЧАТЬ БОЙ").style({ color: "#04101c", fontSize: 16, fontWeight: "bold" })).named("play-ai").style({ width: "100%", backgroundColor: "#00e5ff", borderWidth: 2, borderColor: "#b8f7ff", borderRadius: 8, paddingVertical: 14, marginBottom: 8, alignItems: "center", justifyContent: "center" }).onClick(() => launchMatch("ai")),
      UIButton(UIText("◈ ПРОЛОГ: СПАСИ КЛОНА").style({ color: "#f5f3ff", fontSize: 12, fontWeight: "bold" })).named("play-prologue").style({ width: "100%", backgroundColor: "#1a1033", borderWidth: 1.5, borderColor: "#a855f7", borderRadius: 8, paddingVertical: 11, marginBottom: 8, alignItems: "center", justifyContent: "center" }).onClick(() => launchMatch("prologue")),
      UIRow(
        UIButton(UIText("// ДУЭЛЬ 1×1").style({ color: "#e2e8f0", fontSize: 11, fontWeight: "bold" })).named("play-pvp").style({ flex: 1, backgroundColor: "#111b2b", borderWidth: 1, borderColor: "#334155", borderRadius: 7, paddingVertical: 10, alignItems: "center", justifyContent: "center" }).onClick(() => launchMatch("pvp")),
        UIBox().style({ width: 7 }),
        UIButton(UIText("// ПРАВИЛА").style({ color: "#e2e8f0", fontSize: 11, fontWeight: "bold" })).named("open-rules").style({ flex: 1, backgroundColor: "#111b2b", borderWidth: 1, borderColor: "#334155", borderRadius: 7, paddingVertical: 10, alignItems: "center", justifyContent: "center" }).onClick(() => { showRules.value = true }),
      ).style({ width: "100%", marginBottom: 13 }),
      UIText("ОТРЯД // 4 КЛАССА").style({ color: "#64748b", fontSize: 10, fontWeight: "bold", marginBottom: 7 }),
      UIRow(squadCard("01", "БЕГУН", "ЯДРА + ТАРАН", "#00e5ff"), UIBox().style({ width: 7 }), squadCard("02", "СНАЙПЕР", "РЕЛЬСОТРОН", "#fb7185")).style({ width: "100%", marginBottom: 7 }),
      UIRow(squadCard("03", "ЩИТ", "РИКОШЕТ ×4", "#00f5a0"), UIBox().style({ width: 7 }), squadCard("04", "ЭОН", "КУПОЛ 0.45×", "#a855f7")).style({ width: "100%" }),
      UIText("STRIDER  /  VECTOR  /  AEGIS  /  EON").style({ color: "#334155", fontSize: 8, fontWeight: "bold", textAlign: "center", marginTop: 10 }),
    ).style({ width: "100%", maxWidth: 460, paddingHorizontal: 16, paddingTop: 24, paddingBottom: 26, justifyContent: "space-between", marginHorizontal: "auto" }),
  ).style({ width: "100%", flexGrow: 1 }),
).named("start").style({ backgroundColor: "#050914", alignItems: "center" }).widgets(rulesModal)

const makeArenaOption = (id: ArenaId, badgeColor: string) => {
  const cfg = ARENAS[id]
  return UIButton(
    UIColumn(
      UIRow(
        UIText(cfg.name).style({ color: "#eef4ff", fontSize: 14, fontWeight: "bold", flex: 1 }),
        UIText(() => (saveState.value.selectedArena === id ? "ВЫБРАНО" : "Выбрать")).style({
          color: () => (saveState.value.selectedArena === id ? badgeColor : "#8b9bb8"),
          fontSize: 11,
          fontWeight: "bold",
        }),
      ).style({ width: "100%", alignItems: "center", marginBottom: 4 }),
      UIText(cfg.subtitle).style({ color: "#8b9bb8", fontSize: 11 }),
    ).style({ width: "100%" }),
  )
    .named(`btn-arena-${id}`)
    .style({
      width: "100%",
      backgroundColor: () => (saveState.value.selectedArena === id ? "rgba(255,255,255,0.08)" : "#0b1224"),
      borderWidth: 1.5,
      borderColor: () => (saveState.value.selectedArena === id ? badgeColor : "rgba(255,255,255,0.14)"),
      borderRadius: 12,
      padding: 12,
      marginBottom: 8,
    })
    .onClick(() => {
      unlockSfx()
      setSelectedArena(id)
    })
}

const selectScreen = UIScreen(
  UIScrollable(
    UIColumn(
      UIText("ВЫБОР АРЕНЫ И УМЕНИЯ").style({
        color: "#eef4ff",
        fontSize: 18,
        fontWeight: "bold",
        marginBottom: 4,
        textAlign: "center",
      }),
      UIText("Выбор и открытые умения сохраняются локально").style({
        color: "#8b9bb8",
        fontSize: 11,
        marginBottom: 14,
        textAlign: "center",
      }),
      UIText("АРЕНА").style({
        color: "#00f0ff",
        fontSize: 11,
        fontWeight: "bold",
        marginBottom: 6,
        alignSelf: "flex-start",
      }),
      makeArenaOption("standard", "#00f0ff"),
      makeArenaOption("citadel", "#a855f7"),
      makeArenaOption("rift", "#c084fc"),
      makeArenaOption("prism", "#67e8f9"),
      makeArenaOption("reactor", "#fb923c"),
      UIText("ОТКРЫВАЕМАЯ СПОСОБНОСТЬ (БОЙ С ИИ)").style({
        color: "#ffd166",
        fontSize: 11,
        fontWeight: "bold",
        marginTop: 6,
        marginBottom: 6,
        alignSelf: "flex-start",
      }),
      UIButton(
        UIColumn(
          UIText(() => {
            const sv = saveState.value
            if (!sv.unlockedOverclock) return "ФОРСАЖ (+15% скорость Бегуна)"
            return sv.overclockEnabled ? "ФОРСАЖ: ВКЛ (+15% Бегуну)" : "ФОРСАЖ: ВЫКЛ (+15% Бегуну)"
          }).style({
            color: () => {
              const sv = saveState.value
              if (!sv.unlockedOverclock) return "#8b9bb8"
              return sv.overclockEnabled ? "#2ee59d" : "#eef4ff"
            },
            fontSize: 13,
            fontWeight: "bold",
            marginBottom: 3,
          }),
          UIText(() => {
            const sv = saveState.value
            if (!sv.unlockedOverclock) {
              return `Закрыто • Победи ИИ 1 раз (побед: ${sv.wins}/1)`
            }
            return sv.overclockEnabled
              ? `Открыто (побед: ${sv.wins}) • Нажми, чтобы выключить`
              : `Открыто (побед: ${sv.wins}) • Нажми, чтобы включить`
          }).style({ color: "#8b9bb8", fontSize: 11 }),
        ).style({ width: "100%" }),
      )
        .named("btn-ability-overclock")
        .style({
          width: "100%",
          backgroundColor: () => {
            const sv = saveState.value
            if (!sv.unlockedOverclock) return "#0b1224"
            return sv.overclockEnabled ? "rgba(46,229,157,0.16)" : "#121b33"
          },
          borderWidth: 1.5,
          borderColor: () => {
            const sv = saveState.value
            if (!sv.unlockedOverclock) return "rgba(255,255,255,0.12)"
            return sv.overclockEnabled ? "#2ee59d" : "rgba(255,255,255,0.22)"
          },
          borderRadius: 12,
          padding: 12,
          marginBottom: 14,
        })
        .onClick(() => {
          unlockSfx()
          toggleOverclock()
        }),
      UIButton(UIText("▸ В БОЙ С ИИ").style({ color: "#03111c", fontSize: 14, fontWeight: "bold" }))
        .named("btn-select-play-ai")
        .style({
          width: "100%",
          backgroundColor: "#00d2ff",
          borderRadius: 12,
          paddingVertical: 12,
          marginBottom: 8,
          alignItems: "center",
          justifyContent: "center",
        })
        .onClick(() => launchMatch("ai")),
      UIButton(UIText("▸ ДУЭЛЬ 1 НА 1").style({ color: "#eef4ff", fontSize: 13, fontWeight: "bold" }))
        .named("btn-select-play-pvp")
        .style({
          width: "100%",
          backgroundColor: "#16203a",
          borderWidth: 1,
          borderColor: "rgba(255,255,255,0.16)",
          borderRadius: 12,
          paddingVertical: 11,
          marginBottom: 8,
          alignItems: "center",
          justifyContent: "center",
        })
        .onClick(() => launchMatch("pvp")),
      UIButton(UIText("← Назад в меню").style({ color: "#8b9bb8", fontSize: 13, fontWeight: "bold" }))
        .named("btn-select-back")
        .style({
          width: "100%",
          backgroundColor: "transparent",
          borderRadius: 10,
          paddingVertical: 8,
          alignItems: "center",
          justifyContent: "center",
        })
        .onClick(() => startScreen.open()),
    ).style({
      width: "100%",
      maxWidth: 400,
      backgroundColor: "#0f1628",
      borderWidth: 1,
      borderColor: "rgba(168,85,247,0.40)",
      borderRadius: 20,
      padding: 20,
      alignItems: "center",
      marginVertical: "auto",
      marginHorizontal: "auto",
    }),
  ).style({ width: "100%", flexGrow: 1, padding: 16 }),
)
  .named("select")
  .style({
    backgroundColor: "#070b14",
    alignItems: "center",
  })

startScreen.open()
