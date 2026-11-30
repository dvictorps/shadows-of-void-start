import type { WeaponType } from "../items/types/base";
import { LEVEL_CAP } from "../progression/levels";
import type { SelectableElement, SwingProfile } from "../stats/types";
import {
	CASTER_WEAPON,
	isCasterWeapon,
	type SkillDefinition,
	type SkillId,
	SKILLS,
	WEAPON_SKILLS,
} from "./data";

const SPELL_BASE_AT_LEVEL_1 = 10;
const SPELL_GROWTH_PER_LEVEL = 1.033;
const SPELL_SPREAD = 0.3;
const COST_GROWTH_PER_LEVEL = 0.02;

type SkillSwing = Pick<SwingProfile, "physicalDamage" | "elementalDamage">;
type Range = { min: number; max: number };

export type SpellLevels = Record<SelectableElement, number>;

export interface SkillProfile extends Pick<
	SkillDefinition,
	"pattern" | "cooldownMs" | "alwaysCrit" | "pushback" | "refundOnKill"
> {
	id: SkillId;
	manaCost: number;
	swing: SwingProfile;
}

const ELEMENT_LABEL = {
	fire: "Fire",
	cold: "Cold",
	lightning: "Lightning",
} satisfies Record<SelectableElement, string>;

export function spellBase(level: number): number {
	return SPELL_BASE_AT_LEVEL_1 * SPELL_GROWTH_PER_LEVEL ** (level - 1);
}

function spellRange(level: number, power: number): Range {
	const base = spellBase(level) * power;
	return {
		min: Math.round(base * (1 - SPELL_SPREAD)),
		max: Math.round(base * (1 + SPELL_SPREAD)),
	};
}

const scaled = ({ min, max }: Range, factor: number): Range => ({
	min: Math.round(min * factor),
	max: Math.round(max * factor),
});

export function arcaneDart(
	weapon: "wand" | "staff",
	level: number,
	flat: SwingProfile["elementalDamage"],
): SkillSwing {
	return {
		physicalDamage: spellRange(level, CASTER_WEAPON[weapon].spellPower),
		elementalDamage: flat.map((e) => ({ ...e })),
	};
}

function skillSwing(
	skill: SkillDefinition,
	swing: SwingProfile,
	level: number,
	spellLevels: SpellLevels,
): SkillSwing {
	const { power } = skill;
	if (power.kind === "attack") {
		const factor =
			power.atLevel1 +
			((power.atCap - power.atLevel1) * (level - 1)) / (LEVEL_CAP - 1);
		return {
			physicalDamage: scaled(swing.physicalDamage, factor),
			elementalDamage: swing.elementalDamage.map((e) => ({
				element: e.element,
				...scaled(e, factor),
			})),
		};
	}
	const weapon = isCasterWeapon(swing.weaponType) ? swing.weaponType : "wand";
	const base = spellRange(
		level + spellLevels[power.element],
		CASTER_WEAPON[weapon].spellPower * power.basePower,
	);
	return {
		physicalDamage: { min: 0, max: 0 },
		elementalDamage: [
			{ element: ELEMENT_LABEL[power.element], ...base },
			...swing.elementalDamage.map((e) => ({
				element: e.element,
				...scaled(e, power.effectiveness),
			})),
		],
	};
}

export function skillManaCost(skill: SkillDefinition, level: number): number {
	return Math.round(skill.manaCost * (1 + COST_GROWTH_PER_LEVEL * (level - 1)));
}

export function skillsOf(weaponType: WeaponType): readonly SkillDefinition[] {
	return WEAPON_SKILLS[weaponType].map((id) => SKILLS[id]);
}

export function buildSkillProfiles(
	swing: SwingProfile | undefined,
	level: number,
	spellLevels: SpellLevels,
): SkillProfile[] {
	if (!swing) return [];
	return skillsOf(swing.weaponType).map((skill) => ({
		id: skill.id,
		pattern: skill.pattern,
		cooldownMs: skill.cooldownMs,
		alwaysCrit: skill.alwaysCrit,
		pushback: skill.pushback,
		refundOnKill: skill.refundOnKill,
		manaCost: skillManaCost(skill, level),
		swing: { ...swing, ...skillSwing(skill, swing, level, spellLevels) },
	}));
}
