import { chance, defaultRng, pickRandom, type Rng } from "../../lib/rng";
import type { MonsterId } from "../monsters";
import {
	rollAmbushSchedule,
	rollSpawnGapMs,
	type ZoneEncounterPlan,
} from "./encounter-schedule";

type StopBody =
	| { kind: "encounter"; monsters: readonly MonsterId[]; ambush: boolean }
	| { kind: "camp"; campIndex: number }
	| { kind: "exit" };

export type RouteStop = StopBody & { atMs: number; tile: number };

export interface ZoneRoute {
	budgetMs: number;
	tiles: number;
	stops: readonly RouteStop[];
}

type Encounter = Extract<StopBody, { kind: "encounter" }> & { atMs: number };
type RawStop = Exclude<StopBody, { kind: "exit" }> & { atMs: number };

const MS_PER_TILE = 500;
const MIN_TILES = 16;

export function tileCountFor(budgetMs: number): number {
	return Math.max(MIN_TILES, Math.round(budgetMs / MS_PER_TILE) + 1);
}

interface RouteInput {
	plan: ZoneEncounterPlan;
	budgetMs: number;
	campThresholdsMs: readonly number[];
	monsterPool: readonly MonsterId[];
}

function rollMembers(input: RouteInput, size: number, rng: Rng): MonsterId[] {
	return Array.from({ length: size }, () =>
		pickRandom(input.monsterPool, rng),
	).filter((id) => id !== undefined);
}

function rollEncounters(input: RouteInput, rng: Rng): Encounter[] {
	const { plan, budgetMs, monsterPool } = input;
	if (monsterPool.length === 0) return [];
	const ambushes = rollAmbushSchedule(plan, budgetMs, rng);
	const encounters: Encounter[] = [];
	const add = (atMs: number, size: number, ambush: boolean) => {
		if (atMs >= budgetMs) return;
		encounters.push({
			kind: "encounter",
			atMs,
			monsters: rollMembers(input, size, rng),
			ambush,
		});
	};
	let nextAtMs = rollSpawnGapMs(plan, rng);
	let ambushIndex = 0;
	while (nextAtMs < budgetMs) {
		const ambush = ambushes[ambushIndex];
		if (ambush && ambush.thresholdMs <= nextAtMs) {
			add(ambush.thresholdMs, ambush.packSize, true);
			ambushIndex += 1;
			nextAtMs = Math.max(
				nextAtMs,
				ambush.thresholdMs + rollSpawnGapMs(plan, rng),
			);
			continue;
		}
		add(nextAtMs, chance(plan.pairChance ?? 0, rng) ? 2 : 1, false);
		nextAtMs += rollSpawnGapMs(plan, rng);
	}
	return encounters;
}

function placeOnTiles(raw: readonly RawStop[], budgetMs: number) {
	const tiles = tileCountFor(budgetMs);
	const tileMs = budgetMs / (tiles - 1);
	const entryMs = (tile: number) => Math.round((tile - 0.5) * tileMs);
	const placed: RouteStop[] = [];
	let prev: RouteStop | null = null;
	for (const stop of raw.toSorted((a, b) => a.atMs - b.atMs)) {
		const tile = Math.max(
			1,
			Math.ceil(stop.atMs / tileMs + 0.5),
			(prev?.tile ?? 0) + 1,
		);
		if (tile >= tiles - 1) break;
		prev = { ...stop, tile, atMs: entryMs(tile) };
		placed.push(prev);
	}
	const exit: RouteStop = {
		kind: "exit",
		tile: tiles - 1,
		atMs: entryMs(tiles - 1),
	};
	return { tiles, stops: [...placed, exit] };
}

export function rollZoneRoute(
	input: RouteInput,
	rng: Rng = defaultRng,
): ZoneRoute {
	const encounters = rollEncounters(input, rng);
	const camps: RawStop[] = input.campThresholdsMs.flatMap(
		(thresholdMs, campIndex) =>
			thresholdMs < input.budgetMs
				? [
						{
							kind: "camp" as const,
							atMs: thresholdMs,
							campIndex,
						},
					]
				: [],
	);
	return {
		budgetMs: input.budgetMs,
		...placeOnTiles([...encounters, ...camps], input.budgetMs),
	};
}
