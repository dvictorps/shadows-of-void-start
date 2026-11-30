import { describe, expect, it } from "vitest";

import { type EnemyGroup, lineUp, withEnemy } from "../combat/group";
import type { Enemy } from "../combat/types";
import { MONSTERS, scaleMonsterStats } from "../monsters";
import { areaMultiplier, castPattern } from "./cast";
import { SHARED_AREA_FACTOR, type SkillPattern } from "./data";

function enemy(currentHp: number): Enemy {
	const def = MONSTERS.goblin;
	return {
		slot: 0,
		def,
		currentHp,
		currentBarrier: 0,
		level: 1,
		rarity: "normal",
		mods: [],
		scaled: scaleMonsterStats(def, 1),
		nameSeed: { primary: 0, secondary: 0, epithet: 0 },
	};
}

function cast(
	pattern: SkillPattern,
	hp: number[],
	damage: number,
	target: number | null = null,
) {
	let group: EnemyGroup = lineUp(hp.map(enemy));
	const hits: [slot: number, amount: number][] = [];
	const take = (slot: number, amount: number) => {
		hits.push([slot, amount]);
		const before = group[slot].currentHp;
		group = withEnemy(group, {
			...group[slot],
			currentHp: Math.max(0, before - amount),
		});
		return { overkill: Math.max(0, amount - before) };
	};
	const aimed = castPattern(pattern, target, {
		group: () => group,
		strike: (slot, multiplier) => take(slot, damage * multiplier),
		carry: take,
	});
	return { aimed, hits, left: group.map((e) => e.currentHp) };
}

describe("castPattern", () => {
	it("single hits only the chosen target", () => {
		expect(cast({ kind: "single" }, [50, 50], 30, 1).left).toEqual([50, 20]);
	});

	it("area hits a lone enemy in full and shares against several", () => {
		expect(cast({ kind: "area" }, [90], 30).left).toEqual([60]);
		const shared = cast({ kind: "area" }, [90, 0, 90], 30);
		expect(shared.hits.map(([slot]) => slot)).toEqual([0, 2]);
		expect(shared.hits[0][1]).toBeCloseTo(30 * SHARED_AREA_FACTOR);
	});

	it("keeps the same share however many enemies there are", () => {
		expect(areaMultiplier(1)).toBe(1);
		expect(areaMultiplier(2)).toBe(areaMultiplier(4));
	});

	it("spread goes round the living enemies from the target, all on a lone one", () => {
		const spread = { kind: "spread", hits: 5 } as const;
		expect(cast(spread, [100, 100], 10, 1).hits.map(([s]) => s)).toEqual([
			1, 0, 1, 0, 1,
		]);
		expect(cast(spread, [100], 10).left).toEqual([50]);
		expect(cast(spread, [10, 100], 10).left).toEqual([0, 60]);
	});

	it("carry passes what is left of a kill down the line until it runs out", () => {
		const carry = { kind: "carry" } as const;
		expect(cast(carry, [20, 30, 100], 80).left).toEqual([0, 0, 70]);
		expect(cast(carry, [20, 30, 100], 80, 2).left).toEqual([20, 30, 20]);
		expect(cast(carry, [10, 10], 500).left).toEqual([0, 0]);
	});

	it("does nothing to a dead group", () => {
		const none = cast({ kind: "area" }, [0, 0], 10);
		expect(none.aimed).toBeNull();
		expect(none.hits).toEqual([]);
	});
});
