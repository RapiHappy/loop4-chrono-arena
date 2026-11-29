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

const startScreen = UIScreen(
  UIScrollable(
    UIColumn(
      UIText("ХРОНО-АРЕНА • 4×4 СЕК").style({
        color: "#00f0ff",
        fontSize: 11,
        fontWeight: "bold",
        backgroundColor: "rgba(0,240,255,0.12)",
        borderRadius: 999,
        paddingVertical: 4,
        paddingHorizontal: 10,
        marginBottom: 8,
      }),
      UIText("LOOP 4").style({ color: "#eef4ff", fontSize: 38, fontWeight: "bold", marginBottom: 6 }),
      UIText("За 4 раунда собери команду клонов одним свайпом, перепиши прошлое и забери больше энерго-ядер.").style({
        color: "#8b9bb8",
        fontSize: 13,
        textAlign: "center",
        marginBottom: 18,
      }),
      UIButton(UIText("🎬 СПАСИ КЛОНА • ПРОЛОГ").style({ color: "#e9d5ff", fontSize: 14, fontWeight: "bold" }))
        .named("play-prologue")
        .style({ width: "100%", backgroundColor: "rgba(168,85,247,0.18)", borderWidth: 1, borderColor: "rgba(168,85,247,0.55)", borderRadius: 14, paddingVertical: 12, marginBottom: 10, alignItems: "center", justifyContent: "center" })
        .onClick(() => launchMatch("prologue")),
      UIButton(UIText("⚡ БЫСТРЫЙ БОЙ").style({ color: "#03111c", fontSize: 15, fontWeight: "bold" }))
        .named("play-ai")
        .style({
          width: "100%",
          backgroundColor: "#00d2ff",
          borderRadius: 14,
          paddingVertical: 13,
          marginBottom: 10,
          alignItems: "center",
          justifyContent: "center",
        })
        .onClick(() => launchMatch("ai")),
      UIButton(UIText("🎓 ОБУЧЕНИЕ (3 ШАГА)").style({ color: "#b7ffdf", fontSize: 14, fontWeight: "bold" }))
        .named("play-tutorial")
        .style({
          width: "100%",
          backgroundColor: "rgba(46,229,157,0.16)",
          borderWidth: 1,
          borderColor: "rgba(46,229,157,0.45)",
          borderRadius: 14,
          paddingVertical: 12,
          marginBottom: 10,
          alignItems: "center",
          justifyContent: "center",
        })
        .onClick(() => launchMatch("tutorial")),
      UIButton(UIText("⚔️ ДУЭЛЬ 1 НА 1").style({ color: "#eef4ff", fontSize: 14, fontWeight: "bold" }))
        .named("play-pvp")
        .style({
          width: "100%",
          backgroundColor: "#16203a",
          borderWidth: 1,
          borderColor: "rgba(255,255,255,0.16)",
          borderRadius: 14,
          paddingVertical: 12,
          marginBottom: 10,
          alignItems: "center",
          justifyContent: "center",
        })
        .onClick(() => launchMatch("pvp")),
      UIText(() => {
        const sv = saveState.value
        const arenaName = ARENAS[sv.selectedArena].name
        const ab = !sv.unlockedOverclock ? "Форсаж: закрыт" : sv.overclockEnabled ? "Форсаж: ВКЛ" : "Форсаж: ВЫКЛ"
        return `Арена: ${arenaName} • ${ab}`
      })
        .named("loadout-summary")
        .style({
          color: "#b7c9e8",
          fontSize: 11,
          textAlign: "center",
          marginBottom: 10,
        }),
      UIButton(UIText("Арена и способность").style({ color: "#e9d5ff", fontSize: 13, fontWeight: "bold" }))
        .named("open-select")
        .style({
          width: "100%",
          backgroundColor: "rgba(168,85,247,0.18)",
          borderWidth: 1,
          borderColor: "rgba(168,85,247,0.48)",
          borderRadius: 12,
          paddingVertical: 10,
          marginBottom: 10,
          alignItems: "center",
          justifyContent: "center",
        })
        .onClick(() => {
          unlockSfx()
          selectScreen.open()
        }),
      UIButton(UIText("📖 Правила").style({ color: "#eef4ff", fontSize: 13, fontWeight: "bold" }))
        .named("open-rules")
        .style({
          width: "100%",
          backgroundColor: "#0f1628",
          borderWidth: 1,
          borderColor: "rgba(255,255,255,0.14)",
          borderRadius: 12,
          paddingVertical: 10,
          alignItems: "center",
          justifyContent: "center",
        })
        .onClick(() => {
          showRules.value = true
        }),
      UIRow(
        UIColumn(
          UIText("🏃 Бегун").style({ color: "#eef4ff", fontSize: 11, fontWeight: "bold" }),
          UIText("Ядра + Таран").style({ color: "#8b9bb8", fontSize: 9 }),
        ).style({ flex: 1, alignItems: "center" }),
        UIColumn(
          UIText("🎯 Снайпер").style({ color: "#eef4ff", fontSize: 11, fontWeight: "bold" }),
          UIText("Лазер 0.4с").style({ color: "#8b9bb8", fontSize: 9 }),
        ).style({ flex: 1, alignItems: "center" }),
        UIColumn(
          UIText("🛡️ Щит").style({ color: "#eef4ff", fontSize: 11, fontWeight: "bold" }),
          UIText("Рикошет ×4").style({ color: "#8b9bb8", fontSize: 9 }),
        ).style({ flex: 1, alignItems: "center" }),
        UIColumn(
          UIText("⏳ Эон").style({ color: "#eef4ff", fontSize: 11, fontWeight: "bold" }),
          UIText("Сфера 0.45×").style({ color: "#8b9bb8", fontSize: 9 }),
        ).style({ flex: 1, alignItems: "center" }),
      ).style({
        width: "100%",
        marginTop: 14,
        paddingTop: 12,
        borderTopWidth: 1,
        borderTopColor: "rgba(255,255,255,0.08)",
      }),
    ).style({
      width: "100%",
      maxWidth: 400,
      backgroundColor: "#0f1628",
      borderWidth: 1,
      borderColor: "rgba(0,240,255,0.35)",
      borderRadius: 20,
      padding: 20,
      alignItems: "center",
      marginVertical: "auto",
      marginHorizontal: "auto",
    }),
  ).style({ width: "100%", flexGrow: 1, padding: 16 }),
)
  .named("start")
  .style({
    backgroundColor: "#070b14",
    alignItems: "center",
  })
  .widgets(rulesModal)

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
