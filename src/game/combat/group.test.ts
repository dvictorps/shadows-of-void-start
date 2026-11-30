import { describe, expect, it } from "vitest";

import { MONSTERS, type MonsterRarity, scaleMonsterStats } from "../monsters";
import {
	hasRarity,
	headlinerOf,
	isCleared,
	isSameFight,
	lineUp,
	pickTarget,
	withEnemy,
} from "./group";
import type { Enemy } from "./types";

function makeEnemy(
	currentHp: number,
	{ rarity = "normal" }: { rarity?: MonsterRarity } = {},
): Enemy {
	const def = MONSTERS.goblin;
	return {
		slot: 0,
		def,
		currentHp,
		currentBarrier: 0,
		level: 1,
		rarity,
		mods: [],
		scaled: scaleMonsterStats(def, 1),
		nameSeed: { primary: 0, secondary: 0, epithet: 0 },
	};
}

const trio = (...hp: [number, number, number]) =>
	lineUp(hp.map((current) => makeEnemy(current)));

describe("lineUp", () => {
	it("numbers the enemies by their place and keeps each one's scaled identity", () => {
		const enemies = [makeEnemy(10), makeEnemy(20)];
		const group = lineUp(enemies);
		expect(group.map((e) => e.slot)).toEqual([0, 1]);
		expect(group[1].scaled).toBe(enemies[1].scaled);
	});
});

describe("pickTarget", () => {
	it("takes the first one alive by default", () => {
		expect(pickTarget(trio(10, 10, 10), null)?.slot).toBe(0);
		expect(pickTarget(trio(0, 10, 10), null)?.slot).toBe(1);
	});

	it("takes the chosen one while it lives, then the first one alive", () => {
		expect(pickTarget(trio(10, 10, 10), 2)?.slot).toBe(2);
		expect(pickTarget(trio(10, 10, 0), 2)?.slot).toBe(0);
	});

	it("has no target in a dead or empty group", () => {
		expect(pickTarget(trio(0, 0, 0), 1)).toBeNull();
		expect(pickTarget([], null)).toBeNull();
	});
});

describe("withEnemy / isCleared", () => {
	it("replaces only the enemy in that slot", () => {
		const group = trio(10, 10, 10);
		const next = withEnemy(group, { ...group[1], currentHp: 3 });
		expect(next.map((e) => e.currentHp)).toEqual([10, 3, 10]);
		expect(next[0]).toBe(group[0]);
	});

	it("is cleared only when everyone is dead", () => {
		expect(isCleared(trio(0, 1, 0))).toBe(false);
		expect(isCleared(trio(0, 0, 0))).toBe(true);
	});
});

describe("headlinerOf / hasRarity", () => {
	const group = lineUp([
		makeEnemy(10),
		makeEnemy(10, { rarity: "rare" }),
		makeEnemy(10, { rarity: "magic" }),
	]);

	it("is the rarest enemy, the first one on a tie", () => {
		expect(headlinerOf(group)?.slot).toBe(1);
		expect(headlinerOf(trio(10, 10, 10))?.slot).toBe(0);
		expect(headlinerOf([])).toBeNull();
	});

	it("tells whether any of the rarities is present", () => {
		expect(hasRarity(group, "rare", "unique")).toBe(true);
		expect(hasRarity(group, "unique")).toBe(false);
	});
});

describe("isSameFight", () => {
	it("compares the group by scaled identity, so damage keeps the fight", () => {
		const group = trio(10, 10, 10);
		const started = group.map((e) => e.scaled);
		const hurt = withEnemy(group, { ...group[0], currentHp: 1 });
		expect(isSameFight(started, hurt)).toBe(true);
		expect(isSameFight(started, trio(10, 10, 10))).toBe(false);
		expect(isSameFight(started, group.slice(0, 2))).toBe(false);
	});
});
