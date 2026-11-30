import { AnimatePresence } from "framer-motion";
import { useMemo } from "react";

import type { SkillId } from "#/game/skills/data";
import type { DamageEvent } from "#/hooks/useCombatLoop";
import { m } from "#/paraglide/messages";

import { ConsumableSlot } from "../ConsumableSlot";
import HealthGlobe from "../HealthGlobe";
import FloatingDamage from "./FloatingDamage";
import ManaGlobe from "./ManaGlobe";
import type { SkillView } from "./skill-view";
import SkillBar from "./SkillBar";
import XpStrip from "./XpStrip";

export type ConsumableKey = "potion" | "teleport";

type HoverReporter = (key: ConsumableKey | null) => void;

export type CombatBottomHudProps = {
	events: DamageEvent[];
	playerHp: number;
	maxHp: number;
	barrier: number;
	maxBarrier: number;
	barrierRefillRemaining?: number;
	xp: number;
	xpNeeded: number;
	potions: number;
	canUsePotion: boolean;
	onUsePotion: () => void;
	teleportStones: number;
	canUseTeleportStone: boolean;
	onUseTeleportStone: () => void;
	onConsumableHover?: HoverReporter;
	mana: number;
	maxMana: number;
	skills: readonly SkillView[];
	basicSpell: string | null;
	onCastSkill: (id: SkillId) => void;
	onToggleAutoCast: (id: SkillId) => void;
};

export default function CombatBottomHud({
	events,
	playerHp,
	maxHp,
	barrier,
	maxBarrier,
	barrierRefillRemaining,
	xp,
	xpNeeded,
	potions,
	canUsePotion,
	onUsePotion,
	teleportStones,
	canUseTeleportStone,
	onUseTeleportStone,
	onConsumableHover,
	mana,
	maxMana,
	skills,
	basicSpell,
	onCastSkill,
	onToggleAutoCast,
}: CombatBottomHudProps) {
	const playerEvents = useMemo(
		() => events.filter((e) => e.target === "player"),
		[events],
	);
	const lastPlayerHit = useMemo(
		() => playerEvents.findLast((e) => !e.isMiss && !e.isBlocked) ?? null,
		[playerEvents],
	);
	const onHover: HoverReporter = (key) => onConsumableHover?.(key);
	const hoverAs = (key: ConsumableKey) => (hovered: boolean) =>
		onHover(hovered ? key : null);

	return (
		<div className="relative flex h-44 items-center justify-between gap-6 border-t border-white/15 bg-black/60 px-6 pb-3">
			<div className="relative">
				<HealthGlobe
					hp={playerHp}
					maxHp={maxHp}
					barrier={barrier}
					maxBarrier={maxBarrier}
					barrierRefillRemaining={barrierRefillRemaining}
					size="xl"
					hitToken={lastPlayerHit?.id ?? null}
				/>
				<div className="pointer-events-none absolute inset-0 flex items-center justify-center">
					<AnimatePresence>
						{playerEvents.map((event) => (
							<FloatingDamage key={event.id} event={event} variant="player" />
						))}
					</AnimatePresence>
				</div>
			</div>

			<SkillBar
				skills={skills}
				basicSpell={basicSpell}
				onCast={onCastSkill}
				onToggleAuto={onToggleAutoCast}
			/>

			<ManaGlobe mana={mana} max={maxMana} />

			<div className="absolute right-6 bottom-full z-10 flex w-36 flex-col items-center gap-3 pb-4">
				<ConsumableSlot
					label={m.potion_use_aria()}
					count={potions}
					disabled={!canUsePotion}
					onUse={onUsePotion}
					onHover={hoverAs("potion")}
					size="md"
					art="/assets/sprites/ui/pocaoCura.png"
				/>
				<ConsumableSlot
					label={m.teleport_use_aria()}
					count={teleportStones}
					disabled={!canUseTeleportStone}
					onUse={onUseTeleportStone}
					onHover={hoverAs("teleport")}
					size="md"
					art="/assets/sprites/ui/pedraTeleporte.png"
				/>
			</div>

			<XpStrip xp={xp} xpNeeded={xpNeeded} />
		</div>
	);
}
