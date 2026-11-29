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
    UIText("📖 Как играть в LOOP 4").style({ color: "#eef4ff", fontSize: 20, fontWeight: "bold", marginBottom: 10 }),
    UIText(
      "• 4 раунда по 4 секунды: каждый раунд ты добавляешь 1 нового робота, а прошлые повторяют свои ходы.\n" +
        "• Призраки прошлых бойцов двигаются синхронно со свайпом и с ползунком времени.\n" +
        "• 🏃 Бегун: забирает ядра (+1 в руках, +2 на базе) и таранит Снайперов и Щиты.\n" +
        "• 🎯 Снайпер: заряжается 0.4с и бьёт лазером (сбивает и врагов, и своих!).\n" +
        "• 🛡️ Щит: отражает лазеры до 4 раз — поверни угол зеркала для рикошета.\n" +
        "• ⏳ Эон: ставит хроно-сферу, замедляя движение (0.45×) и заряд Снайпера (0.5×).\n" +
        "• ⚡ Перепиши прошлое: спаси своего Бегуна или сорви выстрел врага!",
    ).style({ color: "#d6e2ff", fontSize: 13, lineHeight: 19, marginBottom: 16 }),
    UIButton(UIText("Понятно, в бой!").style({ color: "#03111c", fontSize: 14, fontWeight: "bold" }))
      .named("btn-close-rules")
      .style({
        width: "100%",
        backgroundColor: "#00d2ff",
        borderRadius: 12,
        paddingVertical: 12,
        alignItems: "center",
        justifyContent: "center",
      })
      .onClick(() => {
        showRules.value = false
      }),
  ).style({
    width: "100%",
    maxWidth: 400,
    backgroundColor: "#0f1628",
    borderWidth: 1,
    borderColor: "rgba(0,240,255,0.38)",
    borderRadius: 18,
    padding: 20,
  }),
)
  .named("rules-modal")
  .style({
    inset: 0,
    overlayColor: "rgba(4,7,15,0.85)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
    display: () => (showRules.value ? "flex" : "none"),
  })

const menuArenaCard = (id: ArenaId, label: string, color: string) =>
  UIButton(UIColumn(
    UIText(label).style({ color: "#f4f7ff", fontSize: 12, fontWeight: "bold", textAlign: "center" }),
    UIText(() => saveState.value.selectedArena === id ? "● ACTIVE" : "SELECT").style({ color: () => saveState.value.selectedArena === id ? color : "#71819f", fontSize: 9, fontWeight: "bold", marginTop: 5 }),
  ).style({ alignItems: "center", justifyContent: "center" }))
  .named("menu-arena-" + id)
  .style({ flex: 1, paddingVertical: 13, paddingHorizontal: 3, backgroundColor: () => saveState.value.selectedArena === id ? "rgba(255,255,255,0.10)" : "#0a1120", borderWidth: 1.5, borderColor: () => saveState.value.selectedArena === id ? color : "rgba(255,255,255,0.12)", borderRadius: 13, alignItems: "center", justifyContent: "center" })
  .onClick(() => { unlockSfx(); setSelectedArena(id) })

const startScreen = UIScreen(
  UIScrollable(
    UIColumn(
      UIText("LOOP 4  //  ХРОНО-АРЕНА").style({ color: "#b7ffdf", fontSize: 12, fontWeight: "bold", marginBottom: 7 }),
      UIText("ПЕРЕПИШИ ПРОШЛОЕ. СПАСИ КОМАНДУ.").style({ color: "#f4f7ff", fontSize: 22, fontWeight: "bold", textAlign: "center", marginBottom: 6 }),
      UIText("4 петли • 4 меха • один точный свайп меняет исход").style({ color: "#8b9bb8", fontSize: 12, textAlign: "center", marginBottom: 18 }),
      UIRow(menuArenaCard("prism", "◈ ПРИЗМА", "#00f5a0"), UIBox().style({ width: 7 }), menuArenaCard("reactor", "◎ РЕАКТОР", "#fb923c"), UIBox().style({ width: 7 }), menuArenaCard("rift", "⟡ РАЗЛОМ", "#c084fc")).style({ width: "100%", marginBottom: 16 }),
      UIButton(UIText("⚡  В БОЙ").style({ color: "#03111c", fontSize: 17, fontWeight: "bold" })).named("play-ai").style({ width: "100%", backgroundColor: "#00d2ff", borderRadius: 16, paddingVertical: 16, marginBottom: 10, alignItems: "center", justifyContent: "center" }).onClick(() => launchMatch("ai")),
      UIButton(UIText("🎬  СПАСИ КЛОНА  •  ПРОЛОГ").style({ color: "#f3e8ff", fontSize: 13, fontWeight: "bold" })).named("play-prologue").style({ width: "100%", backgroundColor: "rgba(168,85,247,0.18)", borderWidth: 1, borderColor: "rgba(192,132,252,0.55)", borderRadius: 14, paddingVertical: 13, marginBottom: 14, alignItems: "center", justifyContent: "center" }).onClick(() => launchMatch("prologue")),
      UIRow(
        UIButton(UIText("⚔️  ДУЭЛЬ 1×1").style({ color: "#eef4ff", fontSize: 12, fontWeight: "bold" })).named("play-pvp").style({ flex: 1, backgroundColor: "#111b30", borderWidth: 1, borderColor: "rgba(255,255,255,0.13)", borderRadius: 12, paddingVertical: 12, alignItems: "center", justifyContent: "center" }).onClick(() => launchMatch("pvp")),
        UIBox().style({ width: 8 }),
        UIButton(UIText("📖  ПРАВИЛА").style({ color: "#eef4ff", fontSize: 12, fontWeight: "bold" })).named("open-rules").style({ flex: 1, backgroundColor: "#111b30", borderWidth: 1, borderColor: "rgba(255,255,255,0.13)", borderRadius: 12, paddingVertical: 12, alignItems: "center", justifyContent: "center" }).onClick(() => { showRules.value = true }),
      ).style({ width: "100%" }),
      UIText("STRIDER  /  VECTOR  /  AEGIS  /  EON").style({ color: "#465675", fontSize: 9, fontWeight: "bold", textAlign: "center", marginTop: 20 }),
    ).style({ width: "100%", maxWidth: 440, paddingHorizontal: 18, paddingTop: 38, paddingBottom: 46, justifyContent: "center", marginHorizontal: "auto" }),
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
      UIButton(UIText("⚡ В БОЙ С ИИ").style({ color: "#03111c", fontSize: 14, fontWeight: "bold" }))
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
      UIButton(UIText("⚔️ ДУЭЛЬ 1 НА 1").style({ color: "#eef4ff", fontSize: 13, fontWeight: "bold" }))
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
