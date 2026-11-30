import {
	ArrowBigDownDash,
	Axe,
	Crosshair,
	Flame,
	Hammer,
	type LucideIcon,
	Snowflake,
	Swords,
	Zap,
} from "lucide-react";

import { areaMultiplier } from "#/game/skills/cast";
import type { SkillId } from "#/game/skills/data";
import type { SkillProfile } from "#/game/skills/profile";
import { damageRange } from "#/game/stats/dps";
import type { ComputedCharacterStats } from "#/game/stats/types";
import type { Cooldowns } from "#/hooks/useSkillResources";
import { m } from "#/paraglide/messages";

interface SkillText {
	name: () => string;
	description: () => string;
	Icon: LucideIcon;
	color: string;
}

export const SKILL_TEXT = {
	groundSlam: {
		name: m.skill_groundSlam_name,
		description: m.skill_groundSlam_desc,
		Icon: Hammer,
		color: "#ffb26b",
	},
	cleave: {
		name: m.skill_cleave_name,
		description: m.skill_cleave_desc,
		Icon: Axe,
		color: "#ff8080",
	},
	bladeDance: {
		name: m.skill_bladeDance_name,
		description: m.skill_bladeDance_desc,
		Icon: Swords,
		color: "#d0e8ff",
	},
	execution: {
		name: m.skill_execution_name,
		description: m.skill_execution_desc,
		Icon: Crosshair,
		color: "#ff4d6d",
	},
	arrowRain: {
		name: m.skill_arrowRain_name,
		description: m.skill_arrowRain_desc,
		Icon: ArrowBigDownDash,
		color: "#ffe27a",
	},
	fireRain: {
		name: m.skill_fireRain_name,
		description: m.skill_fireRain_desc,
		Icon: Flame,
		color: "#ff6b35",
	},
	blizzard: {
		name: m.skill_blizzard_name,
		description: m.skill_blizzard_desc,
		Icon: Snowflake,
		color: "#4fc3f7",
	},
	lightningStorm: {
		name: m.skill_lightningStorm_name,
		description: m.skill_lightningStorm_desc,
		Icon: Zap,
		color: "#ffd54f",
	},
} satisfies Record<SkillId, SkillText>;

export interface SkillView {
	id: SkillId;
	manaCost: number;
	cooldownMs: number;
	cooldownLeftMs: number;
	affordable: boolean;
	auto: boolean;
	damageLine: string;
	sharedLine: string | null;
}

const DISPLAY_TWO_ENEMIES = 2;

function rounded(min: number, max: number) {
	return { min: Math.round(min), max: Math.round(max) };
}

export function damageLines(
	stats: ComputedCharacterStats,
	skill: SkillProfile,
): Pick<SkillView, "damageLine" | "sharedLine"> {
	const { min, max } = damageRange(stats, skill.swing);
	const full = rounded(min, max);
	const { pattern } = skill;
	const shared = areaMultiplier(DISPLAY_TWO_ENEMIES);
	return {
		damageLine:
			pattern.kind === "spread"
				? m.skill_damage_hits({ hits: pattern.hits, ...full })
				: m.skill_damage(full),
		sharedLine:
			pattern.kind === "area"
				? m.skill_shared(rounded(min * shared, max * shared))
				: null,
	};
}

export type SkillLines = readonly ReturnType<typeof damageLines>[];

export function skillLines(stats: ComputedCharacterStats): SkillLines {
	return stats.skills.map((skill) => damageLines(stats, skill));
}

export function skillViews({
	skills,
	lines,
	mana,
	cooldowns,
	autoCast,
}: {
	skills: readonly SkillProfile[];
	lines: SkillLines;
	mana: number;
	cooldowns: Cooldowns;
	autoCast: ReadonlySet<SkillId>;
}): SkillView[] {
	return skills.map((skill, index) => ({
		id: skill.id,
		manaCost: skill.manaCost,
		cooldownMs: skill.cooldownMs,
		cooldownLeftMs: cooldowns[skill.id] ?? 0,
		affordable: mana >= skill.manaCost,
		auto: autoCast.has(skill.id),
		...lines[index],
	}));
}

export function basicSpellLine(stats: ComputedCharacterStats): string | null {
	const swing = stats.swings.at(0);
	if (stats.path !== "spell" || !swing) return null;
	const { min, max } = damageRange(stats, swing);
	return m.skill_damage(rounded(min, max));
}

export function hotkeySkill(
	key: string,
	skills: readonly SkillView[],
): SkillId | null {
	return skills.find((_, index) => key === String(index + 1))?.id ?? null;
}
