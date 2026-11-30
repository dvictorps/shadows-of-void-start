import { useEffect, useRef } from "react";

import { getBossConfig } from "#/game/bosses";
import { type EnemyGroup, headlinerOf } from "#/game/combat/group";
import type { BossIntroStage, RareIntroStage } from "#/hooks/useCombatLoop";

import type { SafeZoneActions } from "./combat-scene/CampScreen";
import CombatArena from "./combat-scene/CombatArena";
import CombatBottomHud, {
	type CombatBottomHudProps,
} from "./combat-scene/CombatBottomHud";
import CombatTopHud from "./combat-scene/CombatTopHud";
import type { CombatSceneState } from "./combat-scene/reveal";
import type { ZonePathState } from "./combat-scene/ZonePath";

export type { ConsumableKey } from "./combat-scene/CombatBottomHud";

type SceneProps = {
	zoneName: string;
	zoneLevel: number;
	state: CombatSceneState;
	isBossNode: boolean;
	rareIntroStage: RareIntroStage;
	bossIntroStage: BossIntroStage;
	enemies: EnemyGroup;
	targetSlot: number | null;
	onSelectTarget: (slot: number) => void;
	lastKillXp?: number;
	ambushActive: boolean;
	onRetreat: () => void;
	bagCount: number;
	onOpenBag: () => void;
	path: ZonePathState;
	onDismissMinibossModal: () => void;
	zoneId: string;
	safeZone: SafeZoneActions;
};

type Props = SceneProps & CombatBottomHudProps;

export default function CombatScene({
	zoneName,
	zoneLevel,
	state,
	isBossNode,
	rareIntroStage,
	bossIntroStage,
	enemies,
	targetSlot,
	onSelectTarget,
	events,
	ambushActive,
	onRetreat,
	bagCount,
	onOpenBag,
	path,
	lastKillXp,
	onDismissMinibossModal,
	zoneId,
	safeZone,
	...bottomHud
}: Props) {
	const enemy = headlinerOf(enemies);
	const bossConfig = enemy ? getBossConfig(enemy) : null;
	const stages = { state, rareIntroStage, bossIntroStage };

	const sectionRef = useRef<HTMLElement>(null);
	useEffect(() => {
		if (state !== "boss_intro" || bossIntroStage !== "impact") return;
		if (!bossConfig || !sectionRef.current) return;
		const section = sectionRef.current;
		section.classList.add("boss-screenshake");
		const cleanup = () => section.classList.remove("boss-screenshake");
		section.addEventListener("animationend", cleanup, { once: true });
		return () => {
			section.removeEventListener("animationend", cleanup);
			section.classList.remove("boss-screenshake");
		};
	}, [state, bossIntroStage, bossConfig]);

	return (
		<section
			ref={sectionRef}
			className="relative flex flex-col overflow-hidden rounded-md border border-white/40 bg-black"
		>
			<CombatTopHud
				zoneName={zoneName}
				zoneLevel={zoneLevel}
				ambushActive={ambushActive}
				bagCount={bagCount}
				onOpenBag={onOpenBag}
				onRetreat={onRetreat}
			/>
			<CombatArena
				stages={stages}
				enemies={enemies}
				targetSlot={targetSlot}
				onSelectTarget={onSelectTarget}
				events={events}
				lastKillXp={lastKillXp}
				isBossNode={isBossNode}
				onDismissMinibossModal={onDismissMinibossModal}
				onRetreat={onRetreat}
				zoneId={zoneId}
				safeZone={safeZone}
				path={path}
			/>
			<CombatBottomHud events={events} {...bottomHud} />
		</section>
	);
}
