import { describe, expect, it } from "vitest";

import { seededRng } from "#/lib/rng";

import { ACT_1 } from "../world";
import { zoneContextFor } from "../world/zone-context";
import { BUILDS, buildStats, starterStats } from "./builds";
import { type RunResult, simulateZoneRun } from "./zone-run";

const RUNS = 60;
const MIN_CLEAR = 0.15;
const POTIONS = 5;
const ZONES = [
	"forest_starter",
	"forest_profunda",
	"pantano",
	"cripta",
	"castelo",
	"fenda_vazio",
];

const statLevel = (zoneId: string) =>
	zoneId === "forest_starter"
		? 1
		: (zoneContextFor(ACT_1, zoneId).level ?? 1) + 2;

const share = (runs: RunResult[], has: (r: RunResult) => boolean) =>
	runs.filter(has).length / runs.length;

function simulate(
	zoneId: string,
	statsFor: (seed: number) => ReturnType<typeof starterStats>,
	useSkills = true,
) {
	const zone = zoneContextFor(ACT_1, zoneId);
	return Array.from({ length: RUNS }, (_, seed) =>
		simulateZoneRun({
			stats: statsFor(seed),
			zone,
			potions: POTIONS,
			level: statLevel(zoneId),
			useSkills,
			rng: seededRng(1000 + seed),
		}),
	);
}

const geared = (index: number, zoneId: string, useSkills = true) => {
	const level = (zoneContextFor(ACT_1, zoneId).level ?? 1) + 2;
	return simulate(
		zoneId,
		(seed) => buildStats(BUILDS[index], level, "magic", seededRng(seed)),
		useSkills,
	);
};

const report: string[] = [];
const pct = (n: number) => `${Math.round(n * 100)}%`.padStart(5);
function record(label: string, results: RunResult[]) {
	const mean = (of: (r: RunResult) => number) =>
		results.reduce((sum, r) => sum + of(r), 0) / results.length;
	report.push(
		`${label.padEnd(34)} clear ${pct(share(results, (r) => !r.died))}  ambush deaths ${pct(share(results, (r) => r.diedInAmbush))}  miniboss ${pct(share(results, (r) => r.diedToMiniboss))}  kills ${mean((r) => r.kills).toFixed(1)}  potions ${mean((r) => r.potionsUsed).toFixed(1)}  ${mean((r) => r.seconds).toFixed(0)}s`,
	);
}

describe("zone balance (simulated)", () => {
	it.each(["warrior", "rogue", "mage"] as const)(
		"a new %s gets a worthwhile bag out of the first zone in starter gear",
		(classId) => {
			const results = simulate("forest_starter", () => starterStats(classId));
			record(`starter ${classId}`, results);
			const kills = results.reduce((sum, r) => sum + r.kills, 0);
			expect(kills / results.length).toBeGreaterThan(8);
		},
	);

	it.each(ZONES)(
		"%s: every build has a fair chance in magic gear",
		(zoneId) => {
			const clears = BUILDS.map((build, index) => {
				const results = geared(index, zoneId);
				record(`${zoneId} ${build.name}`, results);
				return share(results, (r) => !r.died);
			});
			expect(Math.min(...clears)).toBeGreaterThan(MIN_CLEAR);
		},
	);

	it("skills matter: without them fewer runs survive", () => {
		const clear = (useSkills: boolean) =>
			BUILDS.reduce(
				(sum, _, index) =>
					sum +
					share(geared(index, "cripta", useSkills), (r) => !r.died) /
						BUILDS.length,
				0,
			);
		expect(clear(true)).toBeGreaterThan(clear(false));
	});

	it("reports", () => {
		expect(report.length).toBeGreaterThan(0);
		if (process.env.BALANCE_REPORT) process.stdout.write(report.join("\n"));
	});
});
