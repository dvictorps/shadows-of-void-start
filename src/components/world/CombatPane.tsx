import { useMemo } from "react";

import type { BarrierState } from "#/game/combat/barrier";
import { xpToNextLevel } from "#/game/progression/levels";
import type { ComputedCharacterStats } from "#/game/stats/types";
import type { WorldNode } from "#/game/world";
import { translateNodeName } from "#/game/world/i18n";
import type { useCombatLoop } from "#/hooks/useCombatLoop";
import type { CharacterRow } from "#/lib/api-types";

import {
	basicSpellLine,
	skillLines,
	skillViews,
} from "./combat-scene/skill-view";
import CombatScene, { type ConsumableKey } from "./CombatScene";

export function CombatPane({
	node,
	zoneLevel,
	combat,
	stats,
	barrier,
	character,
	bagSize,
	isUsingPotion,
	isUsingTeleportStone,
	isCamping,
	onUsePotion,
	onUseTeleportStone,
	onCamp,
	onRetreat,
	onOpenBag,
	onConsumableHover,
}: {
	node: WorldNode;
	zoneLevel: number;
	combat: ReturnType<typeof useCombatLoop>;
	stats: ComputedCharacterStats;
	barrier: BarrierState;
	character: CharacterRow;
	bagSize: number | undefined;
	isUsingPotion: boolean;
	isUsingTeleportStone: boolean;
	isCamping: boolean;
	onUsePotion: () => void;
	onUseTeleportStone: () => void;
	onCamp: () => void;
	onRetreat: () => void;
	onOpenBag: () => void;
	onConsumableHover: (key: ConsumableKey | null) => void;
}) {
	const maxHp = stats.maxLife;
	const lines = useMemo(() => skillLines(stats), [stats]);
	const basicSpell = useMemo(() => basicSpellLine(stats), [stats]);
	const isBossNode = node.kind === "boss";
	return (
		<CombatScene
			zoneName={translateNodeName(node)}
			zoneLevel={zoneLevel}
			state={combat.state}
			isBossNode={isBossNode}
			rareIntroStage={combat.rareIntroStage}
			bossIntroStage={combat.bossIntroStage}
			enemies={combat.enemies}
			targetSlot={combat.targetSlot}
			onSelectTarget={combat.selectTarget}
			events={combat.events}
			playerHp={combat.playerHp}
			maxHp={maxHp}
			barrier={barrier.current}
			maxBarrier={barrier.max}
			barrierRefillRemaining={barrier.refillRemaining}
			xp={character.xp}
			xpNeeded={xpToNextLevel(character.level)}
			lastKillXp={combat.lastKill?.xp}
			potions={combat.potions}
			canUsePotion={
				combat.potions > 0 && combat.playerHp < maxHp && !isUsingPotion
			}
			onUsePotion={onUsePotion}
			teleportStones={character.teleportStones}
			canUseTeleportStone={
				character.teleportStones > 0 && !isUsingTeleportStone
			}
			onUseTeleportStone={onUseTeleportStone}
			ambushActive={combat.ambushActive}
			onRetreat={onRetreat}
			bagCount={bagSize ?? 0}
			onOpenBag={onOpenBag}
			onConsumableHover={onConsumableHover}
			path={{
				route: combat.route,
				routeSeed: combat.routeSeed,
				nextStopIndex: combat.nextStopIndex,
				elapsedMs: combat.calmariaElapsedMs,
			}}
			onDismissMinibossModal={combat.dismissMinibossModal}
			zoneId={node.id}
			safeZone={{
				campKits: character.campKits,
				canCamp: character.campKits > 0 && !isCamping,
				onCamp,
				teleportStones: character.teleportStones,
				canUseStone: character.teleportStones > 0 && !isUsingTeleportStone,
				onUseStone: onUseTeleportStone,
				onContinue: combat.dismissCamp,
			}}
			mana={combat.mana}
			maxMana={stats.maxMana}
			skills={skillViews({
				skills: stats.skills,
				lines,
				mana: combat.mana,
				cooldowns: combat.cooldowns,
				autoCast: combat.autoCast,
			})}
			basicSpell={basicSpell}
			onCastSkill={combat.castSkill}
			onToggleAutoCast={combat.toggleAutoCast}
		/>
	);
}
