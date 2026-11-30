import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";

import {
	type BarrierState,
	damageBarrier,
	makeBarrierState,
	tickBarrier,
} from "#/game/combat/barrier";
import { POTION_HEAL_FRACTION } from "#/game/combat/constants";
import {
	applyDamageToBarrierThenLife,
	rollEnemyAttack,
	rollPlayerSwing,
} from "#/game/combat/damage";
import {
	type EnemyGroup,
	isAlive,
	isCleared,
	isSameFight,
	pickTarget,
	withEnemy,
} from "#/game/combat/group";
import type { LeechInstance } from "#/game/combat/leech";
import { createLeechInstance, tickLeechInstances } from "#/game/combat/leech";
import type { Enemy } from "#/game/combat/types";
import type { ComputedCharacterStats } from "#/game/stats/types";
import { playPlayerSwingSfx, playSfx } from "#/lib/sfx";

import type { BarrierApi } from "./useBarrier";
import type { DamageEvent } from "./useDamageEvents";
import { useTicker } from "./useTicker";

const TICK_INTERVAL_MS = 50;
const HP_SYNC_INTERVAL_MS = 10000;
const HP_SYNC_CHECK_MS = 1000;

export interface Vitals {
	hpCurrent: number;
	barrierCurrent: number;
}

type Params = {
	active: boolean;
	isEngaged: boolean;
	enemies: EnemyGroup;
	targetSlot: number | null;
	stats: ComputedCharacterStats;
	initialHp: number;
	potions: number;
	barrierApi: BarrierApi;
	onPlayerDeath: () => void;
	resolveKill: (killed: Enemy) => void;
	pushEvent: (event: Omit<DamageEvent, "id">) => void;
	updateEnemy: (next: Enemy) => void;
	syncVitals: (vitals: Vitals) => Promise<void>;
	consumePotion: (clientHp: number) => Promise<void>;
	deps?: CombatTickDeps;
};

export interface CombatTickDeps {
	rollPlayerSwing: typeof rollPlayerSwing;
	rollEnemyAttack: typeof rollEnemyAttack;
	playSfx: typeof playSfx;
	playPlayerSwingSfx: typeof playPlayerSwingSfx;
}

const DEFAULT_COMBAT_TICK_DEPS = {
	rollPlayerSwing,
	rollEnemyAttack,
	playSfx,
	playPlayerSwingSfx,
} satisfies CombatTickDeps;

export function useCombatTick({
	active,
	isEngaged,
	enemies,
	targetSlot,
	stats,
	initialHp,
	potions,
	barrierApi,
	onPlayerDeath,
	resolveKill,
	pushEvent,
	updateEnemy,
	syncVitals,
	consumePotion,
	deps = DEFAULT_COMBAT_TICK_DEPS,
}: Params) {
	const maxHp = stats.maxLife;

	const [playerHp, setPlayerHp] = useState(initialHp);

	const playerHpRef = useRef(playerHp);
	const initialHpRef = useRef(initialHp);
	const lastSyncedHpRef = useRef(initialHp);
	const lastSyncedBarrierRef = useRef(barrierApi.barrierRef.current.current);
	const lastSyncAtRef = useRef(0);
	const { barrierRef } = barrierApi;
	const leechRef = useRef<LeechInstance[]>([]);
	const leechHealAccRef = useRef(0);
	const lastLeechEventRef = useRef(0);
	const deadRef = useRef(false);
	const regenAccRef = useRef(0);

	const enemiesRef = useRef<EnemyGroup>(enemies);
	const targetSlotRef = useRef(targetSlot);

	useLayoutEffect(() => {
		playerHpRef.current = playerHp;
		initialHpRef.current = initialHp;
		enemiesRef.current = enemies;
		targetSlotRef.current = targetSlot;
	});

	const playerProgressRef = useRef(0);
	const enemyProgressRef = useRef<number[]>([]);
	const enemyBarriersRef = useRef<BarrierState[]>([]);
	const nextSwingIndexRef = useRef(0);

	const fightScaledRef = useRef<Enemy["scaled"][]>([]);
	const resetForFreshFight = (group: EnemyGroup) => {
		fightScaledRef.current = group.map((enemy) => enemy.scaled);
		playerProgressRef.current = 0;
		enemyProgressRef.current = group.map(() => 0);
		nextSwingIndexRef.current = 0;
		enemyBarriersRef.current = group.map((enemy) =>
			makeBarrierState(enemy.scaled.barrier),
		);
		leechHealAccRef.current = 0;
		lastLeechEventRef.current = 0;
	};

	const startVisit = useCallback(() => {
		setPlayerHp(initialHpRef.current);
		playerHpRef.current = initialHpRef.current;
		lastSyncedHpRef.current = initialHpRef.current;
		lastSyncedBarrierRef.current = barrierRef.current.current;
		deadRef.current = false;
		leechRef.current = [];
		leechHealAccRef.current = 0;
		lastLeechEventRef.current = 0;
		nextSwingIndexRef.current = 0;
		regenAccRef.current = 0;
	}, [barrierRef]);

	const activeRef = useRef(active);
	useEffect(() => {
		const wasActive = activeRef.current;
		const unsynced =
			playerHpRef.current !== lastSyncedHpRef.current ||
			barrierRef.current.current !== lastSyncedBarrierRef.current;
		// oxlint-disable-next-line you-might-not-need-an-effect/no-event-handler -- flushing HP to the server on deactivation is a sync with an external system; `active` flips from several route paths (retreat, death, travel, the exit modal opening), so there is no single handler to own it.
		if (!active && wasActive && !deadRef.current && unsynced) {
			syncVitals({
				hpCurrent: playerHpRef.current,
				barrierCurrent: barrierRef.current.current,
			}).catch(() => {});
			lastSyncedHpRef.current = playerHpRef.current;
			lastSyncedBarrierRef.current = barrierRef.current.current;
			lastSyncAtRef.current = Date.now();
		}
		activeRef.current = active;
	}, [active, syncVitals, barrierRef]);

	const tickRate = stats.tickRate || 1;
	const hasSwings = stats.swings.length > 0;

	const healPlayer = (amount: number) => {
		if (amount <= 0 || deadRef.current) return 0;
		const next = Math.min(maxHp, playerHpRef.current + amount);
		const healed = next - playerHpRef.current;
		if (healed <= 0) return 0;
		playerHpRef.current = next;
		setPlayerHp(next);
		return healed;
	};

	const applyHeal = (amount: number) => {
		const healed = healPlayer(amount);
		if (healed > 0) {
			pushEvent({ amount: healed, target: "player", isHealing: true });
		}
	};

	useTicker(active && stats.lifeRegen > 0, 100, () => {
		if (deadRef.current || playerHpRef.current >= maxHp) {
			regenAccRef.current = 0;
			return;
		}
		regenAccRef.current += stats.lifeRegen * 0.1;
		if (regenAccRef.current < 1) return;
		const whole = Math.floor(regenAccRef.current);
		regenAccRef.current -= whole;
		healPlayer(whole);
	});

	const tickLeech = (dt: number) => {
		if (leechRef.current.length === 0) return;
		const { healed, instances } = tickLeechInstances(
			leechRef.current,
			dt,
			maxHp,
		);
		leechRef.current = instances;
		if (healed <= 0 || deadRef.current) return;
		leechHealAccRef.current += healPlayer(healed);
		const now = Date.now();
		if (now - lastLeechEventRef.current < 500) return;
		const rounded = Math.round(leechHealAccRef.current);
		if (rounded > 0) {
			pushEvent({ amount: rounded, target: "player", isHealing: true });
		}
		leechHealAccRef.current = 0;
		lastLeechEventRef.current = now;
	};

	const commitEnemy = (next: Enemy) => {
		enemiesRef.current = withEnemy(enemiesRef.current, next);
		updateEnemy(next);
	};

	const tickEnemyBarrier = (enemy: Enemy, dt: number) => {
		const barrier = enemyBarriersRef.current[enemy.slot];
		if (barrier.max <= 0) return;
		const next = tickBarrier(barrier, dt);
		if (next === barrier) return;
		enemyBarriersRef.current[enemy.slot] = next;
		if (Math.floor(next.current) === Math.floor(enemy.currentBarrier)) return;
		commitEnemy({ ...enemy, currentBarrier: next.current });
	};

	const applyDamageToEnemy = (amount: number, slot: number) => {
		const { state: barrier, lifeOverflow } = damageBarrier(
			enemyBarriersRef.current[slot],
			amount,
		);
		enemyBarriersRef.current[slot] = barrier;
		const snapshot = enemiesRef.current[slot];
		const updated: Enemy = {
			...snapshot,
			currentHp: Math.max(0, snapshot.currentHp - lifeOverflow),
			currentBarrier: barrier.current,
		};
		commitEnemy(updated);
		return { updated, hpDamage: lifeOverflow };
	};

	const killIfDead = (updated: Enemy) => {
		if (isAlive(updated)) return;
		applyHeal(stats.lifeOnKill);
		resolveKill(updated);
	};

	const playerSwingTurn = (currentEnemy: Enemy) => {
		const swing = stats.swings[nextSwingIndexRef.current % stats.swings.length];
		nextSwingIndexRef.current =
			(nextSwingIndexRef.current + 1) % stats.swings.length;

		const result = deps.rollPlayerSwing({
			swing,
			stats,
			defender: {
				armor: currentEnemy.scaled.armor,
				evasion: currentEnemy.scaled.evasion,
				accuracy: currentEnemy.scaled.accuracy,
				level: currentEnemy.level,
				resistances: currentEnemy.scaled.resistances,
			},
		});

		if (result.isMiss || result.amount <= 0) {
			pushEvent({
				amount: 0,
				target: "enemy",
				enemySlot: currentEnemy.slot,
				isCrit: false,
				isMiss: true,
			});
			deps.playSfx("combat/errarHit.wav", {
				volume: 0.25,
				pitchVariance: 0.1,
				exclusive: true,
			});
			return;
		}

		const { updated } = applyDamageToEnemy(result.amount, currentEnemy.slot);
		pushEvent({
			amount: result.amount,
			target: "enemy",
			enemySlot: currentEnemy.slot,
			isCrit: result.isCrit,
			weaponType: swing.weaponType,
		});
		deps.playPlayerSwingSfx(swing.weaponType);

		const leechSrc = result.breakdown.physical;
		if (stats.lifeLeechPercent > 0 && leechSrc > 0) {
			const inst = createLeechInstance(leechSrc, stats.lifeLeechPercent);
			if (inst) leechRef.current.push(inst);
		}

		applyHeal(stats.lifeGainOnHit);
		killIfDead(updated);
	};

	const takeHit = (amount: number, isCrit: boolean) => {
		const { lifeOverflow } = barrierApi.applyDamage(amount);
		const { newLife } = applyDamageToBarrierThenLife(
			lifeOverflow,
			0,
			playerHpRef.current,
		);
		playerHpRef.current = newLife;
		setPlayerHp(newLife);
		pushEvent({ amount, target: "player", isCrit });
		deps.playSfx(isCrit ? "combat/critico.wav" : "combat/tomandoHit.wav", {
			volume: 0.3,
			pitchVariance: 0.1,
			exclusive: true,
		});

		if (newLife <= 0 && !deadRef.current) {
			deadRef.current = true;
			deps.playSfx("morte.wav");
			queueMicrotask(() => onPlayerDeath());
		}
	};

	const reflectThorns = (currentEnemy: Enemy) => {
		if (stats.thorns <= 0 || deadRef.current) return;
		const reflected = Math.max(1, Math.floor(stats.thorns));
		const { updated, hpDamage } = applyDamageToEnemy(
			reflected,
			currentEnemy.slot,
		);
		pushEvent({
			amount: hpDamage,
			target: "enemy",
			enemySlot: currentEnemy.slot,
			isThorns: true,
		});
		killIfDead(updated);
	};

	const enemySwingTurn = (currentEnemy: Enemy) => {
		const attack = deps.rollEnemyAttack({
			enemyAccuracy: currentEnemy.scaled.accuracy,
			physicalDamage: currentEnemy.scaled.physicalDamage,
			elementalDamage: currentEnemy.scaled.elementalDamage,
			enemyCriticalChance: currentEnemy.scaled.criticalChance,
			enemyCriticalMultiplier: currentEnemy.scaled.criticalMultiplier,
			enemyGainAsExtra: currentEnemy.scaled.gainAsExtraDamage,
			defender: {
				armor: stats.armor,
				evasion: stats.evasion,
				accuracy: stats.accuracy,
				level: currentEnemy.level,
				resistances: stats.resistances,
				blockChance: stats.blockChance,
			},
		});
		if (attack.isMiss) {
			pushEvent({ amount: 0, target: "player", isMiss: true });
			deps.playSfx("combat/esquiva.wav", {
				volume: 0.5,
				pitchVariance: 0.1,
				exclusive: true,
			});
			return;
		}
		if (attack.isBlocked) {
			pushEvent({ amount: 0, target: "player", isBlocked: true });
			deps.playSfx("combat/block.wav", {
				volume: 0.5,
				pitchVariance: 0.1,
				exclusive: true,
			});
		} else if (attack.amount > 0) {
			takeHit(attack.amount, attack.isCrit);
		}
		reflectThorns(currentEnemy);
	};

	const playerTurn = (dt: number) => {
		playerProgressRef.current += dt * tickRate;
		if (playerProgressRef.current < 1 || !hasSwings) return;
		playerProgressRef.current -= 1;
		const target = pickTarget(enemiesRef.current, targetSlotRef.current);
		if (target) playerSwingTurn(target);
	};

	const enemyTurn = (slot: number, dt: number) => {
		const enemy = enemiesRef.current[slot];
		if (deadRef.current || !isAlive(enemy)) return;
		enemyProgressRef.current[slot] += dt * enemy.scaled.attackSpeed;
		if (enemyProgressRef.current[slot] < 1) return;
		enemyProgressRef.current[slot] -= 1;
		enemySwingTurn(enemy);
	};

	useTicker(active && isEngaged && enemies.length > 0, TICK_INTERVAL_MS, () => {
		if (deadRef.current) return;
		const group = enemiesRef.current;
		if (isCleared(group)) return;
		if (!isSameFight(fightScaledRef.current, group)) resetForFreshFight(group);

		const dt = TICK_INTERVAL_MS / 1000;
		tickLeech(dt);
		for (const enemy of group.filter(isAlive)) tickEnemyBarrier(enemy, dt);

		playerTurn(dt);
		for (const { slot } of group) enemyTurn(slot, dt);
	});

	const forgetSyncedVitals = useCallback(() => {
		lastSyncedHpRef.current = -1;
		lastSyncedBarrierRef.current = -1;
	}, []);

	const vitalsForKill = useCallback((): Vitals => {
		const vitals = {
			hpCurrent: playerHpRef.current,
			barrierCurrent: barrierRef.current.current,
		};
		lastSyncedHpRef.current = vitals.hpCurrent;
		lastSyncedBarrierRef.current = vitals.barrierCurrent;
		lastSyncAtRef.current = Date.now();
		return vitals;
	}, [barrierRef]);

	useTicker(active, HP_SYNC_CHECK_MS, () => {
		if (deadRef.current) return;
		if (Date.now() - lastSyncAtRef.current < HP_SYNC_INTERVAL_MS) return;
		const hpChanged = playerHpRef.current !== lastSyncedHpRef.current;
		const brChanged =
			barrierRef.current.current !== lastSyncedBarrierRef.current;
		if (!hpChanged && !brChanged) return;
		syncVitals(vitalsForKill()).catch(forgetSyncedVitals);
	});

	const drinkPotion = useCallback(async () => {
		if (potions <= 0 || playerHpRef.current >= maxHp) return;
		const prevHp = playerHpRef.current;
		const heal = Math.floor(maxHp * POTION_HEAL_FRACTION);
		const optimisticHp = Math.min(maxHp, prevHp + heal);
		const appliedHeal = optimisticHp - prevHp;
		playerHpRef.current = optimisticHp;
		setPlayerHp(optimisticHp);
		lastSyncedHpRef.current = optimisticHp;
		try {
			await consumePotion(prevHp);
		} catch {
			const reverted = Math.max(0, playerHpRef.current - appliedHeal);
			playerHpRef.current = reverted;
			setPlayerHp(reverted);
			lastSyncedHpRef.current = -1;
		}
	}, [potions, maxHp, consumePotion]);

	const restoreToFull = useCallback(
		(overrideMaxHp?: number) => {
			const hp = overrideMaxHp ?? maxHp;
			playerHpRef.current = hp;
			setPlayerHp(hp);
			lastSyncedHpRef.current = hp;
			lastSyncedBarrierRef.current = barrierRef.current.current;
		},
		[maxHp, barrierRef],
	);

	return {
		playerHp,
		drinkPotion,
		restoreToFull,
		vitalsForKill,
		forgetSyncedVitals,
		startVisit,
	};
}

export type { BarrierState };
