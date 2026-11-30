import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";

import {
	type MonsterId,
	type MonsterRarity,
	rollMonsterRarity,
} from "#/game/monsters";
import {
	rollAmbushRarity,
	type ZoneEncounterPlan,
} from "#/game/world/encounter-schedule";
import {
	type RouteStop,
	rollZoneRoute,
	type ZoneRoute,
} from "#/game/world/zone-route";
import { randInt, seededRng } from "#/lib/rng";

import { useTicker } from "./useTicker";

const CALMARIA_TICK_MS = 100;

const rollRouteSeed = () => randInt(0, 2 ** 31 - 1);

export type GroupMember = { monsterId: MonsterId; rarity: MonsterRarity };

type Params = {
	active: boolean;
	encounterPlan: ZoneEncounterPlan;
	monsterPool: readonly MonsterId[];
	serverVisitId: string | null;
	serverBudgetMs: number | null;
	serverCampThresholdsMs: readonly number[];
	isSearching: boolean;
	postMinibossPauseRef: React.RefObject<boolean>;
	onCampTriggered: (campIndex: number) => void;
	onEncounter: (group: readonly GroupMember[]) => void;
	onExitReached: () => void;
};

export function useEncounterSchedule({
	active,
	encounterPlan,
	monsterPool,
	serverVisitId,
	serverBudgetMs,
	serverCampThresholdsMs,
	isSearching,
	postMinibossPauseRef,
	onCampTriggered,
	onEncounter,
	onExitReached,
}: Params) {
	const [routeSeed, setRouteSeed] = useState(rollRouteSeed);
	const visitIdRef = useRef(serverVisitId);
	useLayoutEffect(() => {
		visitIdRef.current = serverVisitId;
	}, [serverVisitId]);
	const [staleVisitId, setStaleVisitId] = useState<string | null>(null);
	const routeReady = serverVisitId !== null && serverVisitId !== staleVisitId;
	const budgetMs = serverBudgetMs ?? encounterPlan.calmariaBudgetSeconds * 1000;
	const route: ZoneRoute = useMemo(
		() =>
			rollZoneRoute(
				{
					plan: encounterPlan,
					budgetMs,
					campThresholdsMs: serverCampThresholdsMs,
					monsterPool,
				},
				seededRng(routeSeed),
			),
		[encounterPlan, budgetMs, serverCampThresholdsMs, monsterPool, routeSeed],
	);
	const routeRef = useRef(route);
	useLayoutEffect(() => {
		routeRef.current = route;
	}, [route]);

	const [calmariaElapsedMs, setCalmariaElapsedMs] = useState(0);
	const calmariaElapsedMsRef = useRef(0);
	const [nextStopIndex, setNextStopIndex] = useState(0);
	const nextStopIndexRef = useRef(0);
	const [lastStopWasAmbush, setLastStopWasAmbush] = useState(false);

	const moveTo = useCallback((elapsedMs: number, stopIndex: number) => {
		calmariaElapsedMsRef.current = elapsedMs;
		setCalmariaElapsedMs(elapsedMs);
		nextStopIndexRef.current = stopIndex;
		setNextStopIndex(stopIndex);
	}, []);

	const resetForMiniboss = useCallback(() => {
		moveTo(0, 0);
		setLastStopWasAmbush(false);
		setRouteSeed(rollRouteSeed());
	}, [moveTo]);

	const startVisit = useCallback(() => {
		resetForMiniboss();
		setStaleVisitId(visitIdRef.current);
	}, [resetForMiniboss]);

	const arrive = (stop: RouteStop) => {
		const isAmbush = stop.kind === "encounter" && stop.ambush;
		setLastStopWasAmbush(isAmbush);
		if (stop.kind === "camp") {
			onCampTriggered(stop.campIndex);
			return;
		}
		if (stop.kind === "exit") {
			onExitReached();
			return;
		}
		const magicChance = encounterPlan.ambushes?.magicChance ?? 0;
		onEncounter(
			stop.monsters.map((monsterId) => ({
				monsterId,
				rarity: isAmbush ? rollAmbushRarity(magicChance) : rollMonsterRarity(),
			})),
		);
	};

	useTicker(active && isSearching && routeReady, CALMARIA_TICK_MS, () => {
		if (postMinibossPauseRef.current) return;
		const index = nextStopIndexRef.current;
		const stop = routeRef.current.stops[index];
		if (!stop) return;
		const next = calmariaElapsedMsRef.current + CALMARIA_TICK_MS;
		if (next < stop.atMs) {
			moveTo(next, index);
			return;
		}
		moveTo(Math.max(calmariaElapsedMsRef.current, stop.atMs), index + 1);
		arrive(stop);
	});

	return {
		route: routeReady ? route : null,
		routeSeed,
		nextStopIndex,
		calmariaElapsedMs,
		ambushActive: lastStopWasAmbush && !isSearching,
		resetForMiniboss,
		startVisit,
	};
}
