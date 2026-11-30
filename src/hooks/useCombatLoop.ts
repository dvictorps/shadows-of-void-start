import { useCallback, useLayoutEffect, useRef, useState } from "react";

import { bossIntroStageMsFor, findBoss, getBossConfig } from "#/game/bosses";
import type { CombatPhase } from "#/game/combat/constants";
import {
	type EnemyGroup,
	hasRarity,
	headlinerOf,
	isAlive,
	isCleared,
	lineUp,
	pickTarget,
	withEnemy,
} from "#/game/combat/group";
import {
	type BossIntroStage,
	type CombatState,
	derivePhase,
	type Enemy,
	RARE_INTRO_STAGE_MS,
	type RareIntroStage,
} from "#/game/combat/types";
import { rollMonsterLevel } from "#/game/loot/drops";
import {
	applyMonsterMods,
	findMonster,
	type MonsterId,
	type MonsterRarity,
	modCountForRarity,
	rollMonsterMods,
	scaleMonsterStats,
} from "#/game/monsters";
import type { ComputedCharacterStats } from "#/game/stats/types";
import type { BossNodeConfig, CampSource } from "#/game/world";
import type { ZoneEncounterPlan } from "#/game/world/encounter-schedule";
import { pickRandom, randomUnit } from "#/lib/rng";
import { playKillSfx, playSfx } from "#/lib/sfx";

import type { BarrierApi } from "./useBarrier";
import type { CombatMutations } from "./useCombatMutations";
import { useCombatTick, type Vitals } from "./useCombatTick";
import { type DamageEvent, useDamageEvents } from "./useDamageEvents";
import { useDelay } from "./useDelay";
import { useEncounterSchedule } from "./useEncounterSchedule";
import { useStageCascade } from "./useStageCascade";

export type {
	BossIntroStage,
	CampSource,
	CombatPhase,
	DamageEvent,
	Enemy,
	RareIntroStage,
};

type ArgsOf<Name extends keyof CombatMutations> = Parameters<
	CombatMutations[Name]
>[0];

export interface CombatServer {
	recordKill: (args: ArgsOf<"recordKill">) => Promise<{
		potionDropped: boolean;
		newMaxLife?: number;
		newMaxBarrier?: number;
	}>;
	syncHp: (args: ArgsOf<"syncHp">) => Promise<object>;
	consumePotion: (args: ArgsOf<"consumePotion">) => Promise<object>;
	consumeIncense: (args: ArgsOf<"consumeIncense">) => Promise<object>;
	enterCamp: (args: ArgsOf<"enterCamp">) => Promise<object>;
	enterCampViaIncense: (args: ArgsOf<"enterCampViaIncense">) => Promise<object>;
	exitCamp: (args: ArgsOf<"exitCamp">) => Promise<object>;
}

type Params = {
	characterId: number;
	server: CombatServer;
	stats: ComputedCharacterStats;
	initialHp: number;
	barrierApi: BarrierApi;
	potions: number;
	incense: number;
	monsterPool: readonly MonsterId[];
	zoneLevel: number;
	encounterPlan: ZoneEncounterPlan;
	bossNode?: BossNodeConfig | null;
	serverVisitId: string | null;
	serverBudgetMs: number | null;
	serverCampThresholdsMs: readonly number[];
	active: boolean;
	onPlayerDeath: () => void;
	rollGroup?: GroupRoll;
};

export type GroupMember = { monsterId: MonsterId; rarity: MonsterRarity };
type GroupRoll = (member: GroupMember) => readonly GroupMember[];

const ALONE: GroupRoll = (member) => [member];

const VICTORY_DELAY_MS = 800;

function bossProgressFor(bossNode: BossNodeConfig | null | undefined) {
	return {
		warmupDone: !bossNode?.warmupSeconds,
		gauntletFightIndex: bossNode && bossNode.gauntlet.fights > 0 ? 1 : null,
	};
}

const NOOP_RESTORE = (_overrideMaxHp?: number) => {};
const NO_VITALS = (): Vitals | null => null;
const NOOP = () => {};

export function useCombatLoop({
	characterId,
	server,
	stats,
	initialHp,
	barrierApi,
	potions,
	incense,
	monsterPool,
	zoneLevel,
	encounterPlan,
	bossNode,
	serverVisitId,
	serverBudgetMs,
	serverCampThresholdsMs,
	active,
	onPlayerDeath,
	rollGroup = ALONE,
}: Params) {
	const [state, setState] = useState<CombatState>("searching");
	const [rareIntroStage, setRareIntroStage] = useState<RareIntroStage>(null);
	const [bossIntroStage, setBossIntroStage] = useState<BossIntroStage>(null);
	const [enemies, setEnemies] = useState<EnemyGroup>([]);
	const [targetSlot, setTargetSlot] = useState<number | null>(null);
	const [warmupDone, setWarmupDone] = useState(
		() => bossProgressFor(bossNode).warmupDone,
	);
	const [gauntletFightIndex, setGauntletFightIndex] = useState<number | null>(
		() => bossProgressFor(bossNode).gauntletFightIndex,
	);
	const pendingIncenseRef = useRef(false);
	const [lastKill, setLastKill] = useState<{
		xp: number;
		potion: boolean;
	} | null>(null);
	const { events, push: pushEvent } = useDamageEvents();

	const lastKillWasMinibossRef = useRef(false);

	const stateRef = useRef(state);
	const enemiesRef = useRef<EnemyGroup>(enemies);
	useLayoutEffect(() => {
		stateRef.current = state;
		enemiesRef.current = enemies;
	});

	const {
		recordKill,
		syncHp,
		consumePotion: consumePotionMutation,
		consumeIncense,
		enterCamp,
		enterCampViaIncense,
		exitCamp: exitCampMutation,
	} = server;

	const warmupActive = !!bossNode && !warmupDone;

	const {
		resetForMiniboss,
		startVisit: startScheduleVisit,
		isAmbushPackActive,
		startIncenseCamp,
		calmariaElapsedMs,
		...schedule
	} = useEncounterSchedule({
		active,
		encounterPlan,
		monsterPool,
		serverVisitId,
		serverBudgetMs,
		serverCampThresholdsMs,
		isSearching: state === "searching" && (!bossNode || warmupActive),
		postMinibossPauseRef: lastKillWasMinibossRef,
		onCampTriggered: (thresholdIndex) => {
			if (bossNode) return;
			stateRef.current = "acampamento";
			setState("acampamento");
			enterCamp({ characterId, thresholdIndex }).catch(() => {});
		},
		onEncounter: (monsterId, rarity) => {
			engageGroup(
				rollGroup({ monsterId, rarity }).flatMap(
					(member) => spawnMonster(member.monsterId, member.rarity) ?? [],
				),
			);
		},
		onExitReached: () => {
			if (bossNode) {
				setWarmupDone(true);
				return;
			}
			const e = spawnMob(monsterPool, "rare");
			if (e) engageGroup([e]);
		},
	});

	const syncVitals = useCallback(
		async (vitals: Vitals) => {
			await syncHp({ characterId, ...vitals });
		},
		[syncHp, characterId],
	);
	const consumePotion = useCallback(
		async (clientHp: number) => {
			await consumePotionMutation({ characterId, clientHp });
		},
		[consumePotionMutation, characterId],
	);

	const updateEnemyForTick = useCallback((next: Enemy) => {
		enemiesRef.current = withEnemy(enemiesRef.current, next);
		setEnemies(enemiesRef.current);
	}, []);

	const commitGroup = useCallback((group: EnemyGroup) => {
		enemiesRef.current = lineUp(group);
		setEnemies(enemiesRef.current);
		setTargetSlot(null);
	}, []);

	const selectTarget = useCallback((slot: number) => {
		const chosen = enemiesRef.current.find((e) => e.slot === slot);
		if (chosen && isAlive(chosen)) setTargetSlot(slot);
	}, []);

	const restoreToFullRef =
		useRef<(overrideMaxHp?: number) => void>(NOOP_RESTORE);
	const vitalsForKillRef = useRef<() => Vitals | null>(NO_VITALS);
	const forgetSyncedVitalsRef = useRef<() => void>(NOOP);

	const finishFight = useCallback(
		(defeated: EnemyGroup) => {
			stateRef.current = "victory";
			setState("victory");
			const isBossKill = hasRarity(defeated, "unique");
			const endsRoute =
				isBossKill || (bossNode == null && hasRarity(defeated, "rare"));
			lastKillWasMinibossRef.current = endsRoute;
			if (endsRoute) resetForMiniboss();
			if (!isBossKill) return;
			const restart = bossProgressFor(bossNode);
			setWarmupDone(restart.warmupDone);
			setGauntletFightIndex(restart.gauntletFightIndex);
		},
		[bossNode, resetForMiniboss],
	);

	const resolveKill = useCallback(
		(killed: Enemy) => {
			const xpGained = killed.scaled.xpReward;
			setLastKill((prev) => ({
				xp: (prev?.xp ?? 0) + xpGained,
				potion: prev?.potion ?? false,
			}));
			playKillSfx(killed);
			if (isCleared(enemiesRef.current)) finishFight(enemiesRef.current);
			const vitals = vitalsForKillRef.current();
			void (async () => {
				try {
					const result = await recordKill({
						characterId,
						monsterId: killed.def.id,
						monsterLevel: killed.level,
						monsterRarity: killed.rarity,
						clientHp: vitals?.hpCurrent,
						clientBarrier: vitals?.barrierCurrent,
					});
					if (result.newMaxLife !== undefined) {
						restoreToFullRef.current(result.newMaxLife);
						barrierApi.restoreToFull(result.newMaxBarrier);
					}
					if (result.potionDropped) {
						setLastKill((prev) => prev && { ...prev, potion: true });
					}
				} catch {
					forgetSyncedVitalsRef.current();
				}
			})();
		},
		[characterId, recordKill, finishFight, barrierApi],
	);

	const {
		playerHp,
		drinkPotion,
		restoreToFull,
		vitalsForKill,
		forgetSyncedVitals,
		startVisit: startTickVisit,
	} = useCombatTick({
		active,
		isEngaged: state === "engaged",
		enemies,
		targetSlot,
		stats,
		initialHp,
		potions,
		barrierApi,
		onPlayerDeath,
		resolveKill,
		pushEvent,
		updateEnemy: updateEnemyForTick,
		syncVitals,
		consumePotion,
	});
	useLayoutEffect(() => {
		restoreToFullRef.current = restoreToFull;
		vitalsForKillRef.current = vitalsForKill;
		forgetSyncedVitalsRef.current = forgetSyncedVitals;
	});

	const startVisit = useCallback(
		(nextBossNode: BossNodeConfig | null) => {
			pendingIncenseRef.current = false;
			lastKillWasMinibossRef.current = false;
			commitGroup([]);
			setLastKill(null);
			setRareIntroStage(null);
			setBossIntroStage(null);
			const progress = bossProgressFor(nextBossNode);
			setWarmupDone(progress.warmupDone);
			setGauntletFightIndex(progress.gauntletFightIndex);
			stateRef.current = "searching";
			setState("searching");
			startScheduleVisit();
			startTickVisit();
		},
		[commitGroup, startScheduleVisit, startTickVisit],
	);

	const dismissCamp = useCallback(() => {
		if (stateRef.current !== "acampamento") return;
		stateRef.current = "searching";
		setState("searching");
		exitCampMutation({ characterId }).catch(() => {});
	}, [characterId, exitCampMutation]);

	const triggerIncense = useCallback(() => {
		if (incense <= 0) return;
		const s = stateRef.current;
		if (
			s === "rare_intro" ||
			s === "boss_intro" ||
			s === "acampamento" ||
			s === "miniboss_victory"
		)
			return;
		if (s === "engaged" && hasRarity(enemiesRef.current, "rare", "unique"))
			return;
		if (isAmbushPackActive()) return;

		consumeIncense({ characterId }).catch(() => {});

		if (s === "engaged") {
			pendingIncenseRef.current = true;
			return;
		}
		startIncenseCamp();
		stateRef.current = "acampamento";
		setState("acampamento");
		enterCampViaIncense({ characterId }).catch(() => {});
	}, [
		characterId,
		consumeIncense,
		enterCampViaIncense,
		incense,
		isAmbushPackActive,
		startIncenseCamp,
	]);

	function spawnMob(
		pool: readonly MonsterId[],
		rarity: MonsterRarity,
	): Enemy | null {
		const pick = pickRandom(pool);
		return pick ? spawnMonster(pick, rarity) : null;
	}

	function spawnMonster(id: MonsterId, rarity: MonsterRarity): Enemy | null {
		const def = findMonster(id);
		if (!def) return null;
		const level = rollMonsterLevel(zoneLevel);
		const baseScaled = scaleMonsterStats(def, level);
		const mods = rollMonsterMods(modCountForRarity(rarity));
		const scaled = applyMonsterMods(baseScaled, mods);
		return {
			slot: 0,
			def,
			currentHp: scaled.hp,
			currentBarrier: scaled.barrier,
			level,
			rarity,
			mods,
			scaled,
			nameSeed: {
				primary: randomUnit(),
				secondary: randomUnit(),
				epithet: randomUnit(),
			},
		};
	}

	function engageGroup(group: EnemyGroup) {
		if (group.length === 0) return;
		commitGroup(group);
		if (hasRarity(group, "rare")) {
			setRareIntroStage("sprite");
			stateRef.current = "rare_intro";
			setState("rare_intro");
			return;
		}
		setRareIntroStage(null);
		stateRef.current = "engaged";
		setState("engaged");
	}

	useDelay(
		active && state === "searching" && !!bossNode && warmupDone,
		600,
		() => {
			if (!bossNode) return;
			if (gauntletFightIndex !== null) {
				const e = spawnMob(bossNode.gauntlet.monsterPool, "rare");
				if (!e) return;
				commitGroup([e]);
				setRareIntroStage("sprite");
				stateRef.current = "rare_intro";
				setState("rare_intro");
				return;
			}
			const boss = findBoss(bossNode.bossId);
			if (!boss) return;
			const scaled = scaleMonsterStats(boss.template, boss.level);
			const bossEnemy: Enemy = {
				slot: 0,
				def: boss.template,
				currentHp: scaled.hp,
				currentBarrier: scaled.barrier,
				level: boss.level,
				rarity: "unique",
				mods: [],
				scaled,
				nameSeed: { primary: 0, secondary: 0, epithet: 0 },
			};
			commitGroup([bossEnemy]);
			setBossIntroStage("sprite");
			stateRef.current = "boss_intro";
			setState("boss_intro");
			const bossConfig = getBossConfig(bossEnemy);
			if (bossConfig) playSfx(bossConfig.cinematic.entrySfx, { volume: 0.8 });
		},
	);

	const engage = () => {
		stateRef.current = "engaged";
		setState("engaged");
	};
	useStageCascade(
		active && state === "rare_intro",
		rareIntroStage,
		RARE_INTRO_STAGE_MS,
		setRareIntroStage,
		engage,
	);
	useStageCascade(
		active && state === "boss_intro",
		bossIntroStage,
		bossIntroStageMsFor(headlinerOf(enemies)),
		setBossIntroStage,
		engage,
	);

	useDelay(active && state === "victory", VICTORY_DELAY_MS, () => {
		const defeated = enemiesRef.current;
		commitGroup([]);
		setLastKill(null);
		if (
			bossNode &&
			gauntletFightIndex !== null &&
			hasRarity(defeated, "rare")
		) {
			const nextIndex = gauntletFightIndex + 1;
			setGauntletFightIndex(
				nextIndex > bossNode.gauntlet.fights ? null : nextIndex,
			);
			setState("searching");
			return;
		}
		if (lastKillWasMinibossRef.current) {
			lastKillWasMinibossRef.current = false;
			stateRef.current = "miniboss_victory";
			setState("miniboss_victory");
		} else if (pendingIncenseRef.current) {
			pendingIncenseRef.current = false;
			startIncenseCamp();
			stateRef.current = "acampamento";
			setState("acampamento");
			enterCampViaIncense({ characterId }).catch(() => {});
		} else {
			setState("searching");
		}
	});

	const dismissMinibossModal = useCallback(() => {
		if (stateRef.current !== "miniboss_victory") return;
		stateRef.current = "searching";
		setState("searching");
		exitCampMutation({ characterId }).catch(() => {});
	}, [characterId, exitCampMutation]);

	const target = pickTarget(enemies, targetSlot);

	return {
		state,
		rareIntroStage,
		bossIntroStage,
		enemies,
		targetSlot: target?.slot ?? null,
		selectTarget,
		enemy: (state === "engaged" ? target : null) ?? headlinerOf(enemies),
		playerHp,
		potions,
		incense,
		campSource: schedule.campSource,
		ambushActive: schedule.ambushActive,
		route: schedule.route,
		routeSeed: schedule.routeSeed,
		nextStopIndex: schedule.nextStopIndex,
		incenseCampsMs: schedule.incenseCampsMs,
		events,
		lastKill,
		drinkPotion,
		triggerIncense,
		calmariaElapsedMs,
		dismissMinibossModal,
		startVisit,
		dismissCamp,
		phase: derivePhase(state),
	};
}
