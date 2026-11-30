import type { WeaponType } from "../items/types/base";
import type { SelectableElement } from "../stats/types";

export const SKILL_IDS = [
	"groundSlam",
	"cleave",
	"bladeDance",
	"execution",
	"arrowRain",
	"fireRain",
	"blizzard",
	"lightningStorm",
] as const;

export type SkillId = (typeof SKILL_IDS)[number];

export type SkillPattern =
	| { kind: "single" }
	| { kind: "area" }
	| { kind: "carry" }
	| { kind: "spread"; hits: number };

export type SkillPower =
	| { kind: "attack"; atLevel1: number; atCap: number }
	| {
			kind: "spell";
			element: SelectableElement;
			basePower: number;
			effectiveness: number;
	  };

export interface SkillDefinition {
	id: SkillId;
	pattern: SkillPattern;
	power: SkillPower;
	manaCost: number;
	cooldownMs: number;
	alwaysCrit?: boolean;
	pushback?: number;
	refundOnKill?: boolean;
}

export const SHARED_AREA_FACTOR = 2 / 3;

const ATTACK_COST = 20;
const SPELL_COST = 25;
const COOLDOWN_MS = 8000;

const areaSpell = (element: SelectableElement): SkillPower => ({
	kind: "spell",
	element,
	basePower: 2.2,
	effectiveness: 1.5,
});

export const SKILLS = {
	groundSlam: {
		id: "groundSlam",
		pattern: { kind: "area" },
		power: { kind: "attack", atLevel1: 1.1, atCap: 1.4 },
		manaCost: ATTACK_COST,
		cooldownMs: COOLDOWN_MS,
		pushback: 0.6,
	},
	cleave: {
		id: "cleave",
		pattern: { kind: "carry" },
		power: { kind: "attack", atLevel1: 1.8, atCap: 2.3 },
		manaCost: ATTACK_COST,
		cooldownMs: COOLDOWN_MS,
	},
	bladeDance: {
		id: "bladeDance",
		pattern: { kind: "spread", hits: 5 },
		power: { kind: "attack", atLevel1: 0.45, atCap: 0.58 },
		manaCost: ATTACK_COST,
		cooldownMs: COOLDOWN_MS,
	},
	execution: {
		id: "execution",
		pattern: { kind: "single" },
		power: { kind: "attack", atLevel1: 1.6, atCap: 2.1 },
		manaCost: ATTACK_COST,
		cooldownMs: COOLDOWN_MS,
		alwaysCrit: true,
		refundOnKill: true,
	},
	arrowRain: {
		id: "arrowRain",
		pattern: { kind: "area" },
		power: { kind: "attack", atLevel1: 1.6, atCap: 2.05 },
		manaCost: ATTACK_COST,
		cooldownMs: COOLDOWN_MS,
	},
	fireRain: {
		id: "fireRain",
		pattern: { kind: "area" },
		power: areaSpell("fire"),
		manaCost: SPELL_COST,
		cooldownMs: COOLDOWN_MS,
	},
	blizzard: {
		id: "blizzard",
		pattern: { kind: "area" },
		power: areaSpell("cold"),
		manaCost: SPELL_COST,
		cooldownMs: COOLDOWN_MS,
	},
	lightningStorm: {
		id: "lightningStorm",
		pattern: { kind: "area" },
		power: areaSpell("lightning"),
		manaCost: SPELL_COST,
		cooldownMs: COOLDOWN_MS,
	},
} as const satisfies Record<SkillId, SkillDefinition>;

const CASTER_SKILLS = ["fireRain", "blizzard", "lightningStorm"] as const;

export const WEAPON_SKILLS = {
	mace: ["groundSlam"],
	axe: ["cleave"],
	twoHandedAxe: ["cleave"],
	sword: ["bladeDance"],
	greatsword: ["bladeDance"],
	dagger: ["execution"],
	bow: ["arrowRain"],
	wand: CASTER_SKILLS,
	staff: CASTER_SKILLS,
} as const satisfies Record<WeaponType, readonly SkillId[]>;

export function isCasterWeapon(type: WeaponType): type is "wand" | "staff" {
	return type === "wand" || type === "staff";
}

export const CASTER_WEAPON = {
	wand: { spellPower: 1, castSpeed: 1.15 },
	staff: { spellPower: 1.6, castSpeed: 1 },
} as const;
