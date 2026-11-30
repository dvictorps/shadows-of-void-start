import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { useMemo } from "react";

import { Button } from "#/components/ui/button";
import { getBossConfig } from "#/game/bosses";
import { isAlive } from "#/game/combat/group";
import { translateEnemyName } from "#/game/world/i18n";
import type { DamageEvent, Enemy } from "#/hooks/useCombatLoop";
import { m } from "#/paraglide/messages";

import EnemyHpBar from "./EnemyHpBar";
import EnemyNameplate from "./EnemyNameplate";
import EnemySprite from "./EnemySprite";
import FloatingDamage from "./FloatingDamage";
import {
	hpBarVisible,
	type IntroStages,
	isStagedEnemy,
	isVictory,
	nameplateVisible,
} from "./reveal";
import SkillFx from "./SkillFx";
import { useEnemySpriteMotion } from "./useEnemySpriteMotion";

export default function EnemyFigure({
	enemy,
	stages,
	events,
	crowded,
	isTarget,
	onSelect,
}: {
	enemy: Enemy;
	stages: IntroStages;
	events: DamageEvent[];
	crowded: boolean;
	isTarget: boolean;
	onSelect: () => void;
}) {
	const displayName = translateEnemyName(enemy);
	const bossConfig = getBossConfig(enemy);
	const ownEvents = useMemo(
		() =>
			events.filter(
				(e) => e.target === "enemy" && (e.enemySlot ?? 0) === enemy.slot,
			),
		[events, enemy.slot],
	);
	const lastSwingHit = useMemo(
		() => ownEvents.findLast((e) => e.weaponType && !e.isMiss) ?? null,
		[ownEvents],
	);
	const lastSkillHit = useMemo(
		() => ownEvents.findLast((e) => e.skillId) ?? null,
		[ownEvents],
	);
	const alive = isAlive(enemy);
	const { enemyControls, redFlashControls } = useEnemySpriteMotion(ownEvents);
	const selectable = crowded && alive && stages.state === "engaged";

	return (
		<div className="flex min-w-0 max-w-80 flex-1 flex-col items-center justify-center gap-3">
			<EnemyNameplate
				enemy={enemy}
				displayName={displayName}
				bossConfig={bossConfig}
				crowded={crowded}
				visible={alive && nameplateVisible(stages)}
			/>
			<div
				className="relative flex w-full items-center justify-center transition-transform duration-200"
				style={{ transform: enemy.staggered ? "translateY(-24px)" : "none" }}
			>
				{selectable && isTarget && (
					<ChevronDown
						aria-hidden
						data-testid="target-marker"
						className="-translate-x-1/2 pointer-events-none absolute -top-4 left-1/2 z-10 size-10 text-yellow-300"
						strokeWidth={3}
					/>
				)}
				<EnemySprite
					enemy={enemy}
					displayName={displayName}
					bossConfig={bossConfig}
					defeated={!alive || isVictory(stages.state)}
					enemyControls={enemyControls}
					redFlashControls={redFlashControls}
					lastSwingHit={lastSwingHit}
				>
					{selectable && (
						<Button
							variant="bare"
							size="cover"
							onClick={onSelect}
							aria-pressed={isTarget}
							aria-label={m.target_enemy_aria({ name: displayName })}
						/>
					)}
				</EnemySprite>
				{lastSkillHit?.skillId && (
					<SkillFx
						key={lastSkillHit.id}
						skillId={lastSkillHit.skillId}
						seedId={lastSkillHit.id}
					/>
				)}
				{alive && enemy.staggered && (
					<span className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 bg-black/70 px-2 text-amber-300 text-sm uppercase tracking-wider">
						{m.enemy_staggered()}
					</span>
				)}
				<div className="pointer-events-none absolute inset-0 flex items-center justify-center">
					<AnimatePresence>
						{ownEvents.map((event) => (
							<FloatingDamage key={event.id} event={event} />
						))}
					</AnimatePresence>
				</div>
			</div>
			<HpBarSlot enemy={enemy} visible={alive && hpBarVisible(stages)} />
		</div>
	);
}

function HpBarSlot({ enemy, visible }: { enemy: Enemy; visible: boolean }) {
	return (
		<motion.div
			className="flex w-full justify-center px-4"
			initial={{ opacity: 0, y: -6 }}
			animate={{ opacity: visible ? 1 : 0, y: visible ? 0 : -6 }}
			transition={{
				duration: 0.45,
				ease: "easeOut",
				delay: visible && !isStagedEnemy(enemy) ? 0.16 : 0,
			}}
		>
			<EnemyHpBar
				current={enemy.currentHp}
				max={enemy.scaled.hp}
				currentBarrier={enemy.currentBarrier}
				maxBarrier={enemy.scaled.barrier}
			/>
		</motion.div>
	);
}
