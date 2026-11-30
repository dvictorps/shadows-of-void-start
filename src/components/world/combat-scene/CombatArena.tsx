import { AnimatePresence, motion } from "framer-motion";
import type { ReactNode } from "react";

import type { EnemyGroup } from "#/game/combat/group";
import type { DamageEvent } from "#/hooks/useCombatLoop";

import CampScreen, { type SafeZoneActions } from "./CampScreen";
import EnemyFigure from "./EnemyFigure";
import { fightBackdropFor } from "./fight-backdrop";
import FloatingXp from "./FloatingXp";
import { type ArenaView, arenaView, type IntroStages } from "./reveal";
import ZoneCompletePanel from "./ZoneCompletePanel";
import ZonePath, { type ZonePathState } from "./ZonePath";

const LAYER = {
	path: {
		className: "absolute inset-y-0 right-28 left-0 pt-16 pb-4 pl-6",
		inS: 0.5,
		outS: 0.5,
	},
	fight: {
		className:
			"absolute inset-0 isolate flex items-center justify-center px-28 pt-12",
		inS: 0.5,
		outS: 0.5,
	},
	camp: {
		className: "absolute inset-0",
		inS: 4,
		outS: 0.25,
	},
} satisfies Record<ArenaView, { className: string; inS: number; outS: number }>;

export default function CombatArena({
	stages,
	enemies,
	targetSlot,
	onSelectTarget,
	events,
	lastKillXp,
	isBossNode,
	onDismissMinibossModal,
	onRetreat,
	zoneId,
	safeZone,
	path,
}: {
	stages: IntroStages;
	enemies: EnemyGroup;
	targetSlot: number | null;
	onSelectTarget: (slot: number) => void;
	events: DamageEvent[];
	lastKillXp?: number;
	isBossNode: boolean;
	onDismissMinibossModal: () => void;
	onRetreat: () => void;
	zoneId: string;
	safeZone: SafeZoneActions;
	path: ZonePathState;
}) {
	const { state } = stages;
	const view = arenaView(state);

	const layer = LAYER[view];
	const backdrop = fightBackdropFor(zoneId);
	const fight = (
		<>
			{backdrop && <FightBackdrop src={backdrop} />}
			{state === "miniboss_victory" ? (
				<ZoneCompletePanel
					onContinue={onDismissMinibossModal}
					onRetreat={onRetreat}
					showContinue={!isBossNode}
				/>
			) : (
				enemies.map((enemy) => (
					<EnemyFigure
						key={enemy.slot}
						enemy={enemy}
						stages={stages}
						events={events}
						crowded={enemies.length > 1}
						isTarget={enemy.slot === targetSlot}
						onSelect={() => onSelectTarget(enemy.slot)}
					/>
				))
			)}
			<div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
				<AnimatePresence>
					{state === "victory" && lastKillXp !== undefined && (
						<FloatingXp amount={lastKillXp} />
					)}
				</AnimatePresence>
			</div>
		</>
	);
	const content = {
		path: path.route && <ZonePath {...path} route={path.route} />,
		camp: (
			<CampScreen
				zoneId={zoneId}
				keepsAllWithStone={!isBossNode}
				safeZone={safeZone}
			/>
		),
		fight,
	} satisfies Record<ArenaView, ReactNode>;

	return (
		<div className="relative min-h-0 flex-1">
			<AnimatePresence initial={false}>
				<motion.div
					key={view}
					initial={{ opacity: 0 }}
					animate={{
						opacity: 1,
						transition: { duration: layer.inS, ease: "easeInOut" },
					}}
					exit={{
						opacity: 0,
						pointerEvents: "none",
						transition: { duration: layer.outS, ease: "easeIn" },
					}}
					className={layer.className}
				>
					{content[view]}
				</motion.div>
			</AnimatePresence>
		</div>
	);
}

const BACKDROP_ZOOM = 1.35;

function FightBackdrop({ src }: { src: string }) {
	return (
		<div
			aria-hidden
			className="-z-10 pointer-events-none absolute inset-0 overflow-hidden"
			style={{ willChange: "transform" }}
		>
			<img
				src={src}
				alt=""
				data-testid="fight-backdrop"
				draggable={false}
				className="absolute bottom-0 left-1/2 max-w-none object-cover object-bottom"
				style={{
					width: `${BACKDROP_ZOOM * 100}%`,
					height: `${BACKDROP_ZOOM * 100}%`,
					transform: "translateX(-50%)",
				}}
			/>
			<div
				className="absolute inset-0"
				style={{
					background:
						"radial-gradient(ellipse 75% 70% at 50% 62%, transparent 35%, rgba(0, 0, 0, 0.75) 100%), linear-gradient(to bottom, rgba(0, 0, 0, 0.55), transparent 35%), linear-gradient(rgba(8, 10, 14, 0.42), rgba(8, 10, 14, 0.42))",
				}}
			/>
		</div>
	);
}
