import { describe, expect, it } from "vitest";

import type { WeaponType } from "../items/types/base";
import { LEVEL_CAP } from "../progression/levels";
import type { SwingProfile } from "../stats/types";
import { CASTER_WEAPON, SKILLS, WEAPON_SKILLS } from "./data";
import {
	arcaneDart,
	buildSkillProfiles,
	skillManaCost,
	spellBase,
} from "./profile";

const NO_LEVELS = { fire: 0, cold: 0, lightning: 0 };

function swing(
	weaponType: WeaponType,
	overrides: Partial<SwingProfile> = {},
): SwingProfile {
	return {
		source: "mainHand",
		itemId: "w",
		weaponType,
		physicalDamage: { min: 100, max: 200 },
		elementalDamage: [],
		baseCritChance: 5,
		baseAttackSpeed: 1,
		...overrides,
	};
}

const profile = (
	weapon: WeaponType,
	level = 1,
	overrides: Partial<SwingProfile> = {},
	levels = NO_LEVELS,
) => buildSkillProfiles(swing(weapon, overrides), level, levels);

describe("skills by weapon", () => {
	it("gives one skill to attack weapons and one per element to casters", () => {
		expect(profile("mace").map((s) => s.id)).toEqual(["groundSlam"]);
		expect(profile("twoHandedAxe").map((s) => s.id)).toEqual(["cleave"]);
		for (const weapon of ["wand", "staff"] as const) {
			expect(profile(weapon).map((s) => s.id)).toEqual([
				"fireRain",
				"blizzard",
				"lightningStorm",
			]);
		}
	});

	it("has no skill unarmed", () => {
		expect(buildSkillProfiles(undefined, 1, NO_LEVELS)).toEqual([]);
	});

	it("only lists skills that exist", () => {
		for (const ids of Object.values(WEAPON_SKILLS)) {
			for (const id of ids) expect(SKILLS[id].id).toBe(id);
		}
	});
});

describe("attack skills", () => {
	it("are a share of the weapon that grows slowly with level", () => {
		const at = (level: number) =>
			profile("axe", level)[0].swing.physicalDamage.min;
		expect(at(1)).toBe(180);
		expect(at(LEVEL_CAP)).toBe(230);
	});

	it("carry the weapon's elemental damage with the same share", () => {
		const [cleave] = profile("axe", 1, {
			elementalDamage: [{ element: "Fire", min: 10, max: 20 }],
		});
		expect(cleave.swing.elementalDamage).toEqual([
			{ element: "Fire", min: 18, max: 36 },
		]);
	});
});

describe("spells", () => {
	it("grow from their own base, not from the weapon", () => {
		expect(spellBase(1)).toBe(10);
		expect(spellBase(LEVEL_CAP)).toBeGreaterThan(240);
		const weak = profile("wand", 20, { physicalDamage: { min: 1, max: 1 } });
		expect(weak).toEqual(
			profile("wand", 20).map((s) => ({
				...s,
				swing: { ...s.swing, physicalDamage: { min: 0, max: 0 } },
			})),
		);
	});

	it("are of one element only, with no physical part", () => {
		for (const { swing: spell } of profile("wand")) {
			expect(spell.physicalDamage).toEqual({ min: 0, max: 0 });
			expect(spell.elementalDamage).toHaveLength(1);
		}
	});

	it("take gear flat damage times the effectiveness", () => {
		const [fireRain] = profile("wand", 1, {
			elementalDamage: [{ element: "Cold", min: 10, max: 20 }],
		});
		expect(fireRain.swing.elementalDamage).toContainEqual({
			element: "Cold",
			min: 15,
			max: 30,
		});
	});

	it("hit harder from a staff", () => {
		const max = (weapon: "wand" | "staff") =>
			profile(weapon, 50)[0].swing.elementalDamage[0].max;
		expect(max("staff") / max("wand")).toBeCloseTo(
			CASTER_WEAPON.staff.spellPower,
			1,
		);
	});

	it("gain levels only for the element the gear names", () => {
		const base = profile("wand", 30);
		const boosted = profile("wand", 30, {}, { ...NO_LEVELS, cold: 5 });
		expect(boosted[0]).toEqual(base[0]);
		expect(boosted[1].swing.elementalDamage[0].max).toBeGreaterThan(
			base[1].swing.elementalDamage[0].max,
		);
	});
});

describe("Arcane Dart", () => {
	it("is physical in the code and keeps the weapon's flat damage", () => {
		const flat = [{ element: "Fire", min: 3, max: 8 }];
		expect(arcaneDart("wand", 1, flat)).toEqual({
			physicalDamage: { min: 7, max: 13 },
			elementalDamage: flat,
		});
	});
});

describe("skillManaCost", () => {
	it("starts at the declared cost and grows with level", () => {
		expect(skillManaCost(SKILLS.cleave, 1)).toBe(20);
		expect(skillManaCost(SKILLS.cleave, LEVEL_CAP)).toBe(60);
	});
});
