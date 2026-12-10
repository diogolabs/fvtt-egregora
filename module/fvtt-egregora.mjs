import { EGREGORA_CONFIG } from "./config.mjs";
import { registerSettings, registerStatusEffects } from "./settings.mjs";
import { EgregoraCharacterData, EgregoraNpcData, EgregoraVehicleData } from "./data/actors.mjs";
import {
  EgregoraArmorData,
  EgregoraCriticalData,
  EgregoraDefectData,
  EgregoraGearData,
  EgregoraMutationData,
  EgregoraQualityData,
  EgregoraSkillData,
  EgregoraSpellData,
  EgregoraTalentData,
  EgregoraWeaponData,
} from "./data/items.mjs";
import { EgregoraActor } from "./documents/actor.mjs";
import { EgregoraItem } from "./documents/item.mjs";
import { EgregoraChatMessage, enforceChatButtonVisibility } from "./documents/chat-message.mjs";
import { EgregoraCombat, registerCombatSocket } from "./documents/combat.mjs";
import { EgregoraChatLog } from "./applications/chat-log.mjs";
import { EgregoraRollDialog } from "./applications/roll-dialog.mjs";
import { EgregoraSpellDialog } from "./applications/spell-dialog.mjs";
import { EgregoraActorSheet } from "./sheets/actor-sheet.mjs";
import { EgregoraItemSheet } from "./sheets/item-sheet.mjs";
import { YearZeroRollManager } from "../lib/yzur.js";
import { registerDice3D } from "./helpers/dice-so-nice.mjs";
import { registerCombatTrackerHooks } from "./helpers/combat-tracker.mjs";
import {
  executeEgregoraRoll,
  executeSpellCast,
  registerRollSocket,
  rollContaminationTest,
  rollCriticalTable,
  rollFearTest,
  rollHibernationTest,
  rollMutationTable,
  rollPanicTable,
  rollPermanentTraumaCheck,
  rollVehicleCritTable,
} from "./helpers/rolls.mjs";

globalThis.egregora = {
  config: EGREGORA_CONFIG,
  documents: { EgregoraActor, EgregoraItem, EgregoraChatMessage, EgregoraCombat },
  applications: { EgregoraRollDialog, EgregoraSpellDialog, EgregoraActorSheet, EgregoraItemSheet },
  models: {
    EgregoraCharacterData,
    EgregoraNpcData,
    EgregoraVehicleData,
    EgregoraSkillData,
    EgregoraTalentData,
    EgregoraQualityData,
    EgregoraDefectData,
    EgregoraGearData,
    EgregoraWeaponData,
    EgregoraArmorData,
    EgregoraSpellData,
    EgregoraMutationData,
    EgregoraCriticalData,
  },
  rolls: {
    executeEgregoraRoll,
    executeSpellCast,
    rollContaminationTest,
    rollFearTest,
    rollPanicTable,
    rollPermanentTraumaCheck,
    rollHibernationTest,
    rollMutationTable,
    rollCriticalTable,
    rollVehicleCritTable,
  },
};

function registerHandlebarsHelpers() {
  const fallbackHelpers = {
    eq: (a, b) => a === b,
    ne: (a, b) => a !== b,
    gt: (a, b) => Number(a) > Number(b),
    gte: (a, b) => Number(a) >= Number(b),
    lt: (a, b) => Number(a) < Number(b),
    lte: (a, b) => Number(a) <= Number(b),
    and: (...args) => args.slice(0, -1).every(Boolean),
    or: (...args) => args.slice(0, -1).some(Boolean),
    not: a => !a,
  };
  for (const [name, fn] of Object.entries(fallbackHelpers)) {
    if (!Handlebars.helpers[name]) {
      Handlebars.registerHelper(name, fn);
    }
  }

  Handlebars.registerHelper("add", (a, b) => (Number(a) || 0) + (Number(b) || 0));
  Handlebars.registerHelper("upper", str => String(str ?? "").toUpperCase());
  Handlebars.registerHelper("times", (n, block) => {
    let out = "";
    const count = Math.max(0, Number(n) || 0);
    for (let i = 1; i <= count; i++) {
      out += block.fn(i);
    }
    return out;
  });
}

Hooks.once("init", () => {
  console.log("fvtt-egregora | Initializing Egrégora: O Mundo Oculto (YZE) System");

  CONFIG.EGREGORA = EGREGORA_CONFIG;
  registerSettings();
  registerStatusEffects();
  registerHandlebarsHelpers();

  CONFIG.Actor.documentClass = EgregoraActor;
  CONFIG.Actor.dataModels = {
    character: EgregoraCharacterData,
    npc: EgregoraNpcData,
    vehicle: EgregoraVehicleData,
  };

  CONFIG.Item.documentClass = EgregoraItem;
  CONFIG.Item.dataModels = {
    skill: EgregoraSkillData,
    talent: EgregoraTalentData,
    quality: EgregoraQualityData,
    defect: EgregoraDefectData,
    gear: EgregoraGearData,
    weapon: EgregoraWeaponData,
    armor: EgregoraArmorData,
    spell: EgregoraSpellData,
    mutation: EgregoraMutationData,
    critical: EgregoraCriticalData,
  };

  CONFIG.ChatMessage.documentClass = EgregoraChatMessage;
  CONFIG.ui.chat = EgregoraChatLog;

  CONFIG.Combat.documentClass = EgregoraCombat;
  CONFIG.Combat.initiative = { formula: "1d10", decimals: 0 };
  CONFIG.Cards.presets = foundry.utils.mergeObject(CONFIG.Cards.presets ?? {}, {
    initiative: {
      label: "EGREGORA.Combat.InitiativeDeckPreset",
      src: `systems/${EGREGORA_CONFIG.ID}/assets/cards/initiative-deck.json`,
      type: "deck",
    },
  });
  registerCombatTrackerHooks();

  const DocumentSheetConfig = foundry.applications?.apps?.DocumentSheetConfig
    ?? globalThis.DocumentSheetConfig;
  const ActorDoc = foundry.documents?.Actor ?? globalThis.Actor;
  const ItemDoc = foundry.documents?.Item ?? globalThis.Item;

  // Unregister legacy V1 core sheets on Foundry v13 (v14 does not pre-register core V1 sheets)
  if ((game.release?.generation ?? 13) < 14) {
    const CoreActorSheet = foundry.appv1?.sheets?.ActorSheet;
    const CoreItemSheet = foundry.appv1?.sheets?.ItemSheet;
    if (CoreActorSheet) {
      DocumentSheetConfig.unregisterSheet(ActorDoc, "core", CoreActorSheet);
    }
    if (CoreItemSheet) {
      DocumentSheetConfig.unregisterSheet(ItemDoc, "core", CoreItemSheet);
    }
  }

  DocumentSheetConfig.registerSheet(ActorDoc, EGREGORA_CONFIG.ID, EgregoraActorSheet, {
    types: ["character", "npc", "vehicle"],
    makeDefault: true,
    label: "EGREGORA.Sheet.Actor",
  });

  DocumentSheetConfig.registerSheet(ItemDoc, EGREGORA_CONFIG.ID, EgregoraItemSheet, {
    types: ["skill", "talent", "quality", "defect", "gear", "weapon", "armor", "spell", "mutation", "critical"],
    makeDefault: true,
    label: "EGREGORA.Sheet.Item",
  });

  YearZeroRollManager.register("egregora", {
    Roll: {
      baseTemplate: `systems/${EGREGORA_CONFIG.ID}/templates/dice/broll.hbs`,
      chatTemplate: `systems/${EGREGORA_CONFIG.ID}/templates/dice/roll.hbs`,
      tooltipTemplate: `systems/${EGREGORA_CONFIG.ID}/templates/dice/tooltip.hbs`,
      infosTemplate: `systems/${EGREGORA_CONFIG.ID}/templates/dice/infos.hbs`,
    },
  });
});

Hooks.once("diceSoNiceReady", registerDice3D);

Hooks.once("ready", async () => {
  registerCombatSocket();
  registerRollSocket();
  Hooks.on("renderChatMessageHTML", (message, html) => {
    enforceChatButtonVisibility(message, html);
  });
  Hooks.on("hotbarDrop", (bar, data, slot) => {
    if (data.type === "Item" && data.uuid) {
      createItemMacro(data, slot);
      return false;
    }
  });
  Hooks.on("renderGamePause", (_app, html) => {
    applyPauseGlyph(html);
  });
  applyPauseGlyph(document.getElementById("pause"));
  await seedInitialWorldScenes();
});

function applyPauseGlyph(root) {
  const el = root instanceof HTMLElement ? root : root?.[0];
  const img = el?.querySelector?.("img");
  if (!img) return;
  const glyphSrc = `systems/${EGREGORA_CONFIG.ID}/assets/glyph.png`;
  if (!img.getAttribute("src")?.endsWith("assets/glyph.png")) {
    img.src = glyphSrc;
  }
}

async function ensureSceneBackground(scene, src, bgColor = "#0d0808") {
  if (!scene || !src) return false;
  let updated = false;

  // Foundry v14: Scene backgrounds live on embedded Level documents (scene.levels)
  if (scene.levels?.size > 0) {
    const defaultLevel = (scene.initialLevel && scene.levels.get(scene.initialLevel))
      ?? scene.levels.contents?.[0];
    if (defaultLevel && !defaultLevel.background?.src) {
      await defaultLevel.update({
        background: { src },
        backgroundColor: bgColor,
      });
      updated = true;
    }
  } else if (!scene.background?.src) {
    // Foundry v13: Scene background lives directly on scene.background.src
    await scene.update({
      background: { src },
      backgroundColor: bgColor,
    });
    updated = true;
  }

  if (updated) {
    try {
      const thumbData = await scene.createThumbnail?.();
      if (thumbData?.thumb) {
        await scene.update({ thumb: thumbData.thumb });
      }
    } catch {
      // ignore thumbnail generation fallback errors
    }
  }
  return updated;
}

async function seedInitialWorldScenes() {
  if (!game.user?.isGM) return;
  const ID = EGREGORA_CONFIG.ID;
  const defaultSceneSrc = {
    landing: `systems/${ID}/assets/backgrounds/fundo-001.jpg`,
    combatMap: `systems/${ID}/assets/scenes/mapa-combate-001.jpg`,
  };

  if (game.settings.get(ID, "initialScenesSeeded")) {
    // Auto-repair default scenes created in v0.4.2 on Foundry v14 where Level background.src was empty
    for (const scene of game.scenes) {
      const kind = scene.flags?.[ID]?.defaultScene;
      if (kind && defaultSceneSrc[kind]) {
        try {
          await ensureSceneBackground(scene, defaultSceneSrc[kind]);
        } catch (err) {
          console.warn("fvtt-egregora | Failed to repair default scene background:", err);
        }
      }
    }
    return;
  }

  try {
    if (game.scenes.size === 0) {
      const gridless = CONST.GRID_TYPES?.GRIDLESS ?? 0;
      const scenes = await Scene.createDocuments([
        {
          name: game.i18n.localize("EGREGORA.Scenes.LandingName"),
          active: false,
          navigation: true,
          navOrder: 0,
          background: {
            src: defaultSceneSrc.landing,
          },
          width: 1672,
          height: 941,
          padding: 0,
          backgroundColor: "#0d0808",
          grid: {
            type: gridless,
            size: 100,
            distance: 1,
            units: "m",
          },
          tokenVision: false,
          fog: { exploration: false },
          flags: { [ID]: { defaultScene: "landing" } },
        },
        {
          name: game.i18n.localize("EGREGORA.Scenes.CombatMapName"),
          active: false,
          navigation: true,
          navOrder: 1,
          background: {
            src: defaultSceneSrc.combatMap,
          },
          width: 2400,
          height: 1697,
          padding: 0.05,
          backgroundColor: "#0d0808",
          grid: {
            type: gridless,
            size: 100,
            distance: 1,
            units: "m",
          },
          tokenVision: false,
          fog: { exploration: false },
          flags: { [ID]: { defaultScene: "combatMap" } },
        },
      ]);

      const [landing, combatMap] = scenes ?? [];
      if (landing) await ensureSceneBackground(landing, defaultSceneSrc.landing);
      if (combatMap) await ensureSceneBackground(combatMap, defaultSceneSrc.combatMap);
      if (landing && !landing.active) {
        await landing.activate();
      }
    }
    await game.settings.set(ID, "initialScenesSeeded", true);
  } catch (err) {
    console.warn("fvtt-egregora | Failed to seed initial world scenes:", err);
  }
}

async function createItemMacro(data, slot) {
  const item = await Item.fromDropData(data);
  if (!item || !item.actor) {
    return ui.notifications.warn(game.i18n.localize("EGREGORA.Notifications.MacroOwnedItemsOnly"));
  }
  const macroName = `${item.actor.name}: ${item.name}`;
  const command = `(await fromUuid("${data.uuid}"))?.roll();`;
  let macro = game.macros.find(m => m.name === macroName && m.command === command);
  if (!macro) {
    macro = await Macro.create({
      name: macroName,
      type: "script",
      img: item.img,
      command,
      flags: { "fvtt-egregora.itemMacro": true },
    });
  }
  game.user.assignHotbarMacro(macro, slot);
}
