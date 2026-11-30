// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RolledSwing } from "#/game/combat/damage";
import { type EnemyGroup, lineUp, withEnemy } from "#/game/combat/group";
import type { SkillId } from "#/game/skills/data";
import { buildSkillProfiles } from "#/game/skills/profile";
import type { ComputedCharacterStats, SwingProfile } from "#/game/stats/types";

import { makeEnemy, makeStats } from "./combat-test-fixtures";
import { useBarrier } from "./useBarrier";
import { useCombatTick } from "./useCombatTick";

const NO_AUTO: ReadonlySet<SkillId> = new Set();

type TickParams = Parameters<typeof useCombatTick>[0];

const TICK_MS = 50;

const hit = (amount: number): RolledSwing => ({
	amount,
	isCrit: false,
	isMiss: false,
	isBlocked: false,
	breakdown: { physical: amount, cold: 0, fire: 0, lightning: 0, void: 0 },
});

function fight(
	start: EnemyGroup,
	{
		stats = {},
		damage = 10,
		autoCast = NO_AUTO,
		enemyDamage = 1,
		hp = 1000,
	}: {
		stats?: Partial<ComputedCharacterStats>;
		damage?: number;
		autoCast?: ReadonlySet<SkillId>;
		enemyDamage?: number;
		hp?: number;
	} = {},
) {
	let group = lineUp(start);
	let targetSlot: number | null = null;
	const playerStats = makeStats({ maxLife: hp, ...stats });
	const resolveKill = vi.fn<TickParams["resolveKill"]>();
	const pushEvent = vi.fn<TickParams["pushEvent"]>();
	const onPlayerDeath = vi.fn<TickParams["onPlayerDeath"]>();
	const updateEnemy: TickParams["updateEnemy"] = (next) => {
		group = withEnemy(group, next);
	};
	const { result, rerender } = renderHook(() => {
		const barrierApi = useBarrier({ maxBarrier: 0, active: true });
		return useCombatTick({
			active: true,
			isEngaged: true,
			enemies: group,
			targetSlot,

			autoCast,
			stats: playerStats,
			initialHp: hp,
			potions: 0,
			barrierApi,
			onPlayerDeath,
			resolveKill,
			pushEvent,
			updateEnemy,
			syncVitals: async () => {},
			consumePotion: async () => {},
			deps: {
				rollPlayerSwing: ({ multiplier = 1, alwaysCrit = false }) => ({
					...hit(damage * multiplier),
					isCrit: alwaysCrit,
				}),
				rollEnemyAttack: () => hit(enemyDamage),
				playSfx: () => {},
				playPlayerSwingSfx: () => {},
			},
		});
	});
	return {
		result,
		resolveKill,
		pushEvent,
		onPlayerDeath,
		hps: () => group.map((e) => e.currentHp),
		barriers: () => group.map((e) => e.currentBarrier),
		staggered: () => group.map((e) => e.staggered ?? false),
		target: (slot: number) => {
			targetSlot = slot;
			rerender();
		},
		cast: (id: SkillId) => {
			act(() => result.current.castSkill(id));
			rerender();
		},
		ticks: (n: number) => {
			for (let i = 0; i < n; i++) {
				act(() => {
					vi.advanceTimersByTime(TICK_MS);
				});
				rerender();
			}
		},
	};
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe("useCombatTick — groups", () => {
	it("hits one enemy at a time, moving on when it dies", () => {
		const f = fight([makeEnemy(20), makeEnemy(20)]);
		f.ticks(1);
		expect(f.hps()).toEqual([10, 20]);
		f.ticks(2);
		expect(f.hps()).toEqual([0, 10]);
	});

	it("hits the chosen target, and the first one alive once that dies", () => {
		const f = fight([makeEnemy(20), makeEnemy(20), makeEnemy(20)]);
		f.target(2);
		f.ticks(2);
		expect(f.hps()).toEqual([20, 20, 0]);
		f.ticks(1);
		expect(f.hps()).toEqual([10, 20, 0]);
	});

	it("keeps the player's attack bar when the target changes", () => {
		const f = fight([makeEnemy(50), makeEnemy(50)], {
			stats: { tickRate: 10 },
		});
		f.ticks(1);
		f.target(1);
		f.ticks(1);
		expect(f.hps()).toEqual([50, 40]);
	});

	it("lets every living enemy attack, each on its own bar", () => {
		const fast = makeEnemy(1000, { scaled: { attackSpeed: 20 } });
		const slow = makeEnemy(1000, { scaled: { attackSpeed: 10 } });
		const f = fight([fast, slow], { damage: 1 });
		f.ticks(1);
		expect(f.result.current.playerHp).toBe(999);
		f.ticks(1);
		expect(f.result.current.playerHp).toBe(997);
	});

	it("stops an enemy killed this tick from attacking, not the others", () => {
		const f = fight([makeEnemy(10), makeEnemy(1000)]);
		f.ticks(1);
		expect(f.result.current.playerHp).toBe(999);
	});

	it("reports each kill once, in the order they fall", () => {
		const f = fight([makeEnemy(10), makeEnemy(10)]);
		f.ticks(5);
		expect(f.resolveKill.mock.calls.map(([killed]) => killed.slot)).toEqual([
			0, 1,
		]);
	});

	it("reflects thorns to each attacker and can kill several in one tick", () => {
		const f = fight([makeEnemy(100), makeEnemy(5), makeEnemy(5)], {
			stats: { thorns: 5 },
		});
		f.ticks(1);
		expect(f.hps()).toEqual([85, 0, 0]);
		expect(f.resolveKill).toHaveBeenCalledTimes(2);
	});

	it("keeps a barrier per enemy", () => {
		const shielded = () =>
			makeEnemy(100, { currentBarrier: 30, scaled: { barrier: 30 } });
		const f = fight([shielded(), shielded()]);
		f.ticks(1);
		expect(f.barriers()).toEqual([20, 30]);
		expect(f.hps()).toEqual([100, 100]);
	});

	it("tags enemy events with the slot that was hit", () => {
		const f = fight([makeEnemy(100), makeEnemy(100)]);
		f.target(1);
		f.ticks(1);
		expect(f.pushEvent).toHaveBeenCalledWith(
			expect.objectContaining({ target: "enemy", enemySlot: 1, amount: 10 }),
		);
	});

	it("kills the player once, and no later enemy hits a corpse", () => {
		const f = fight([makeEnemy(1000), makeEnemy(1000)], {
			hp: 5,
			enemyDamage: 5,
		});
		f.ticks(1);
		const taken = f.pushEvent.mock.calls.filter(
			([event]) => event.target === "player",
		);
		expect(taken).toHaveLength(1);
		expect(f.result.current.playerHp).toBe(0);
	});
});

describe("useCombatTick — skills", () => {
	const armed = (
		weaponType: SwingProfile["weaponType"],
		stats: Partial<ComputedCharacterStats> = {},
	): Partial<ComputedCharacterStats> => {
		const swing = { ...makeStats().swings[0], weaponType };
		return {
			tickRate: 0.0001,
			maxMana: 100,
			swings: [swing],
			skills: buildSkillProfiles(swing, 1, { fire: 0, cold: 0, lightning: 0 }),
			...stats,
		};
	};

	it("casts once, pays the mana and waits for the cooldown", () => {
		const f = fight([makeEnemy(100)], { stats: armed("bow") });
		f.cast("arrowRain");
		f.cast("arrowRain");
		expect(f.hps()).toEqual([90]);
		expect(f.result.current.mana).toBe(80);
	});

	it("does nothing without the weapon that gives the skill", () => {
		const f = fight([makeEnemy(100)], { stats: armed("bow") });
		f.cast("cleave");
		expect(f.hps()).toEqual([100]);
		expect(f.result.current.mana).toBe(100);
	});

	it("shares area damage between several enemies", () => {
		const f = fight([makeEnemy(100), makeEnemy(100)], {
			stats: armed("bow"),
			damage: 30,
		});
		f.cast("arrowRain");
		expect(f.hps()).toEqual([80, 80]);
	});

	it("carries a cleave's leftover damage, through barriers, to the next enemy", () => {
		const shielded = makeEnemy(100, {
			currentBarrier: 10,
			scaled: { barrier: 10 },
		});
		const f = fight([makeEnemy(20), shielded], {
			stats: armed("axe"),
			damage: 50,
		});
		f.cast("cleave");
		expect(f.hps()).toEqual([0, 80]);
		expect(f.barriers()).toEqual([0, 0]);
		expect(f.resolveKill).toHaveBeenCalledOnce();
	});

	it("gives the mana and the cooldown back when an execution kills", () => {
		const f = fight([makeEnemy(10), makeEnemy(100)], {
			stats: armed("dagger"),
		});
		f.cast("execution");
		expect(f.result.current.mana).toBe(100);
		f.cast("execution");
		expect(f.hps()).toEqual([0, 90]);
		expect(f.result.current.mana).toBe(80);
		expect(f.pushEvent).toHaveBeenCalledWith(
			expect.objectContaining({ skillId: "execution", isCrit: true }),
		);
	});

	it("delays and marks the enemies a ground slam hits", () => {
		const slow = () => makeEnemy(1000, { scaled: { attackSpeed: 1 } });
		const f = fight([slow(), slow()], { stats: armed("mace") });
		f.ticks(10);
		f.cast("groundSlam");
		expect(f.staggered()).toEqual([true, true]);
		f.ticks(10);
		expect(f.staggered()).toEqual([false, false]);
		expect(f.result.current.playerHp).toBe(1000);
		f.ticks(12);
		expect(f.result.current.playerHp).toBeLessThan(1000);
	});

	it("counts life on hit once per cast, however many it hits", () => {
		const f = fight([makeEnemy(100), makeEnemy(100), makeEnemy(100)], {
			stats: armed("bow", { lifeGainOnHit: 5 }),
			enemyDamage: 100,
		});
		f.ticks(1);
		const hurt = f.result.current.playerHp;
		f.cast("arrowRain");
		expect(f.result.current.playerHp).toBe(hurt + 5);
	});

	it("recasts a checked skill by itself, and only that one", () => {
		const f = fight([makeEnemy(100)], {
			stats: armed("wand"),
			autoCast: new Set<SkillId>(["blizzard"]),
		});
		f.ticks(3);
		expect(f.hps()).toEqual([90]);
		expect(Object.keys(f.result.current.cooldowns)).toEqual(["blizzard"]);
		f.ticks(161);
		expect(f.hps()).toEqual([80]);
	});

	it("gains mana on hit and on kill", () => {
		const f = fight([makeEnemy(10)], {
			stats: armed("bow", { manaGainOnHit: 3, manaOnKill: 4 }),
		});
		f.cast("arrowRain");
		expect(f.result.current.mana).toBe(87);
	});
});
