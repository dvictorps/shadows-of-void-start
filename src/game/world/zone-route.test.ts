import { describe, expect, it } from "vitest";

import { seededRng } from "#/lib/rng";

import type { ZoneEncounterPlan } from "./encounter-schedule";
import { rollZoneRoute } from "./zone-route";

const PLAN: ZoneEncounterPlan = {
	calmariaBudgetSeconds: 10,
	gapBetweenSpawns: { min: 1, max: 1 },
	campFractions: [0.5],
};

const AMBUSH_PLAN: ZoneEncounterPlan = {
	...PLAN,
	ambushes: {
		fractions: [0.3],
		packSize: { min: 3, max: 3 },
		magicChance: 1,
	},
};

const POOL = ["goblin", "slime"] as const;

function route(
	over: Partial<Parameters<typeof rollZoneRoute>[0]> = {},
	seed = 1,
) {
	return rollZoneRoute(
		{
			plan: PLAN,
			budgetMs: 10_000,
			campThresholdsMs: [],
			monsterPool: POOL,
			...over,
		},
		seededRng(seed),
	);
}

describe("rollZoneRoute", () => {
	it("lays the route on half-second tiles and ends on the exit tile", () => {
		const { stops, tiles, budgetMs } = route();
		expect(budgetMs).toBe(10_000);
		expect(tiles).toBe(21);
		expect(stops.map((s) => s.tile)).toEqual([
			3, 5, 7, 9, 11, 13, 15, 17, 19, 20,
		]);
		expect(stops.at(-1)).toEqual({ kind: "exit", tile: 20, atMs: 9750 });
	});

	it("triggers each stop as the walker enters its tile", () => {
		for (const stop of route({ plan: AMBUSH_PLAN }).stops) {
			expect(stop.atMs).toBe((stop.tile - 0.5) * 500);
		}
	});

	it("draws every encounter from the zone's monster pool", () => {
		const monsters = route().stops.flatMap((s) =>
			s.kind === "encounter" ? s.monsters : [],
		);
		expect(monsters.length).toBeGreaterThan(0);
		for (const id of monsters) expect(POOL).toContain(id);
	});

	it("fits more tiles and encounters in a longer rolled budget", () => {
		const short = route({ budgetMs: 8000 });
		const long = route({ budgetMs: 12_000 });
		expect(long.tiles).toBeGreaterThan(short.tiles);
		expect(long.stops.length).toBeGreaterThan(short.stops.length);
	});

	it("places the server's camps on their tile, never before the threshold, and drops one past the exit", () => {
		const { stops } = route({ campThresholdsMs: [4500, 10_000] });
		const camps = stops.filter((s) => s.kind === "camp");
		expect(camps).toEqual([
			{ kind: "camp", campIndex: 0, tile: 10, atMs: 4750 },
		]);
		const camp = stops.findIndex((s) => s.kind === "camp");
		expect(stops[camp - 1]).toMatchObject({ kind: "encounter", tile: 9 });
		expect(stops[camp + 1]).toMatchObject({ kind: "encounter", tile: 11 });
	});

	it("never puts an enemy on a camp's tile", () => {
		for (let seed = 0; seed < 50; seed++) {
			const { stops } = route(
				{ plan: AMBUSH_PLAN, campThresholdsMs: [2500, 5000, 7500] },
				seed,
			);
			const campTiles = new Set(
				stops.filter((s) => s.kind === "camp").map((s) => s.tile),
			);
			const enemyTiles = stops.flatMap((s) =>
				s.kind === "encounter" ? [s.tile] : [],
			);
			expect(enemyTiles.filter((t) => campTiles.has(t))).toEqual([]);
		}
	});

	it("puts a whole ambush in one encounter, on a tile of its own", () => {
		const { stops } = route({ plan: AMBUSH_PLAN });
		const ambushes = stops.filter((s) => s.kind === "encounter" && s.ambush);
		expect(ambushes).toHaveLength(1);
		expect(ambushes[0]).toMatchObject({ monsters: { length: 3 } });
		const tiles = stops.map((s) => s.tile);
		expect(new Set(tiles).size).toBe(tiles.length);
	});

	it("rolls regular encounters of one or two by the zone's pair chance", () => {
		const sizes = (pairChance: number) =>
			route({ plan: { ...PLAN, pairChance }, budgetMs: 200_000 }).stops.flatMap(
				(s) => (s.kind === "encounter" ? [s.monsters.length] : []),
			);
		expect(new Set(sizes(0))).toEqual(new Set([1]));
		expect(new Set(sizes(1))).toEqual(new Set([2]));
		expect(new Set(sizes(0.5))).toEqual(new Set([1, 2]));
	});

	it("is reproducible under the same seed", () => {
		expect(route({ plan: AMBUSH_PLAN }, 7)).toEqual(
			route({ plan: AMBUSH_PLAN }, 7),
		);
	});

	it("leaves only the exit when the pool is empty", () => {
		expect(route({ monsterPool: [] }).stops).toEqual([
			{ kind: "exit", tile: 20, atMs: 9750 },
		]);
	});
});
