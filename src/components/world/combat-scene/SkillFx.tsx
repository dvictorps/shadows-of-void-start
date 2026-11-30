import {
	motion,
	type TargetAndTransition,
	type Transition,
} from "framer-motion";

import type { SkillId } from "#/game/skills/data";
import { hashStringToUnit } from "#/lib/rng";

import { SKILL_TEXT } from "./skill-view";

type FxKind = "rain" | "bolt" | "slash" | "wave" | "pierce";

interface FxMotion {
	initial: TargetAndTransition;
	animate: TargetAndTransition;
	transition: Transition;
}

interface SkillFxStyle {
	kind: FxKind;
	count: number;
	width: number;
	height: number;
}

const FX = {
	groundSlam: { kind: "wave", count: 2, width: 260, height: 70 },
	cleave: { kind: "slash", count: 1, width: 300, height: 14 },
	bladeDance: { kind: "slash", count: 2, width: 200, height: 5 },
	execution: { kind: "pierce", count: 1, width: 12, height: 240 },
	arrowRain: { kind: "rain", count: 10, width: 3, height: 70 },
	fireRain: { kind: "rain", count: 9, width: 18, height: 46 },
	blizzard: { kind: "rain", count: 16, width: 9, height: 9 },
	lightningStorm: { kind: "bolt", count: 3, width: 7, height: 320 },
} satisfies Record<SkillId, SkillFxStyle>;

const SLANT = { arrowRain: 12, fireRain: 8, blizzard: 40 };

function slantOf(id: SkillId): number {
	return id === "arrowRain" || id === "fireRain" || id === "blizzard"
		? SLANT[id]
		: 0;
}

export default function SkillFx({
	skillId,
	seedId,
}: {
	skillId: SkillId;
	seedId: string;
}) {
	const style = FX[skillId];
	const { color } = SKILL_TEXT[skillId];
	return (
		<div
			aria-hidden
			data-testid={`skill-fx-${skillId}`}
			className="pointer-events-none absolute inset-0 flex items-center justify-center"
		>
			{Array.from({ length: style.count }, (_, i) => (
				<Piece
					key={i}
					skillId={skillId}
					color={color}
					seed={hashStringToUnit(`${seedId}-${i}`)}
					index={i}
				/>
			))}
		</div>
	);
}

function Piece({
	skillId,
	color,
	seed,
	index,
}: {
	skillId: SkillId;
	color: string;
	seed: number;
	index: number;
}) {
	const { kind, count, width, height } = FX[skillId];
	const offset = ((index + seed) / count - 0.5) * 240;
	const motionByKind = {
		rain: {
			initial: { x: offset - slantOf(skillId), y: -190, opacity: 1 },
			animate: { x: offset + slantOf(skillId), y: 90, opacity: [1, 1, 0] },
			transition: { duration: 0.35, delay: seed * 0.25, ease: "easeIn" },
		},
		bolt: {
			initial: { x: offset * 0.6, y: -60, opacity: 0, skewX: seed * 30 - 15 },
			animate: { opacity: [0, 1, 0.2, 1, 0] },
			transition: { duration: 0.35, delay: index * 0.07 },
		},
		slash: {
			initial: { scaleX: 0, opacity: 1, rotate: -40 + seed * 80 },
			animate: { scaleX: 1, opacity: 0 },
			transition: { duration: 0.3, ease: "easeOut" },
		},
		wave: {
			initial: { y: 100, scale: 0.2, opacity: 1 },
			animate: { scale: 1.2, opacity: 0 },
			transition: { duration: 0.45, delay: index * 0.1, ease: "easeOut" },
		},
		pierce: {
			initial: { y: -120, scaleY: 0, opacity: 1 },
			animate: { y: 0, scaleY: 1, opacity: 0 },
			transition: { duration: 0.3, ease: "easeIn" },
		},
	} satisfies Record<FxKind, FxMotion>;
	const pieceMotion: FxMotion = motionByKind[kind];
	const hollow = kind === "wave";
	return (
		<motion.div
			className={`absolute ${kind === "slash" ? "" : "rounded-full"}`}
			style={{
				width,
				height,
				background: hollow ? "transparent" : color,
				border: hollow ? `4px solid ${color}` : undefined,
				filter: `drop-shadow(0 0 8px ${color})`,
			}}
			initial={pieceMotion.initial}
			animate={pieceMotion.animate}
			transition={pieceMotion.transition}
		/>
	);
}
