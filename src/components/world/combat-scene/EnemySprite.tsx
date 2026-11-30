import {
	AnimatePresence,
	motion,
	type useAnimationControls,
} from "framer-motion";
import { type ReactNode, useState } from "react";
import { createPortal } from "react-dom";

import { portalTarget, useGameStage } from "#/components/game-stage/context";
import type { BossConfig } from "#/game/bosses";
import type { DamageEvent, Enemy } from "#/hooks/useCombatLoop";

import HitFx from "../HitFx";
import MonsterTooltip from "../MonsterTooltip";
import { isStagedEnemy } from "./reveal";

const SHOWN = { opacity: 1, scale: 1, y: 0, filter: "blur(0px)" };
const ENTRANCE = {
	staged: { opacity: 0, scale: 1.2, y: 0, filter: "blur(0px)" },
	plain: { opacity: 0, scale: 1, y: 8, filter: "blur(4px)" },
};
const DEFEATED = {
	staged: { opacity: 0, scale: 1, y: 0, filter: "blur(0px)" },
	plain: { opacity: 0, scale: 1, y: 8, filter: "blur(4px)" },
};

type Controls = ReturnType<typeof useAnimationControls>;

export default function EnemySprite({
	enemy,
	displayName,
	bossConfig,
	defeated,
	enemyControls,
	redFlashControls,
	lastSwingHit,
	children,
}: {
	enemy: Enemy;
	displayName: string;
	bossConfig: BossConfig | null;
	defeated: boolean;
	enemyControls: Controls;
	redFlashControls: Controls;
	lastSwingHit: DamageEvent | null;
	children?: ReactNode;
}) {
	const [hoveredSprite, setHoveredSprite] = useState<HTMLDivElement | null>(
		null,
	);
	const staged = isStagedEnemy(enemy);
	return (
		<motion.div
			className="group relative w-full max-w-64"
			initial={ENTRANCE[staged ? "staged" : "plain"]}
			animate={defeated ? DEFEATED[staged ? "staged" : "plain"] : SHOWN}
			transition={{
				duration: defeated ? 0.5 : staged ? 0.7 : 0.4,
				ease: defeated ? "easeIn" : "easeOut",
			}}
			onMouseEnter={(e) => setHoveredSprite(e.currentTarget)}
			onMouseLeave={() => setHoveredSprite(null)}
		>
			<motion.div
				className={`relative aspect-square w-full ${enemy.rarity === "unique" ? "scale-150" : ""}`}
				animate={enemyControls}
			>
				<img
					src={enemy.def.sprite}
					alt={displayName}
					draggable={false}
					className="pointer-events-none h-full w-full select-none object-contain"
				/>
				<motion.div
					aria-hidden
					initial={{ opacity: 0 }}
					animate={redFlashControls}
					className="pointer-events-none absolute inset-0"
					style={{
						backgroundColor: "#ff2a2a",
						WebkitMaskImage: `url(${enemy.def.sprite})`,
						maskImage: `url(${enemy.def.sprite})`,
						WebkitMaskRepeat: "no-repeat",
						maskRepeat: "no-repeat",
						WebkitMaskPosition: "center",
						maskPosition: "center",
						WebkitMaskSize: "contain",
						maskSize: "contain",
					}}
				/>
			</motion.div>
			<AnimatePresence>
				{lastSwingHit && (
					<HitFx
						key={lastSwingHit.id}
						weaponType={lastSwingHit.weaponType ?? "sword"}
						isCrit={lastSwingHit.isCrit}
					/>
				)}
			</AnimatePresence>
			{children}
			{enemy.rarity !== "normal" && hoveredSprite && (
				<SpriteTooltipPortal
					sprite={hoveredSprite}
					enemy={enemy}
					bossConfig={bossConfig}
				/>
			)}
		</motion.div>
	);
}

function SpriteTooltipPortal({
	sprite,
	enemy,
	bossConfig,
}: {
	sprite: HTMLDivElement;
	enemy: Enemy;
	bossConfig: BossConfig | null;
}) {
	const stage = useGameStage();
	if (!sprite.isConnected) return null;
	const rect = stage.toStage(sprite.getBoundingClientRect());
	return createPortal(
		<div
			className="pointer-events-none fixed z-[9999]"
			style={{
				top: rect.bottom + 8,
				left: rect.left + rect.width / 2,
				transform: "translateX(-50%)",
			}}
		>
			<MonsterTooltip enemy={enemy} bossConfig={bossConfig} />
		</div>,
		portalTarget(stage),
	);
}
