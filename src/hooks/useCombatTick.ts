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
import { castPattern } from "#/game/skills/cast";
import type { SkillId } from "#/game/skills/data";
import type { SkillProfile } from "#/game/skills/profile";
import type { ComputedCharacterStats, SwingProfile } from "#/game/stats/types";
import { playPlayerSwingSfx, playSfx } from "#/lib/sfx";

import type { BarrierApi } from "./useBarrier";
import type { DamageEvent } from "./useDamageEvents";
import { useSkillResources } from "./useSkillResources";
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
	autoCast: ReadonlySet<SkillId>;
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

interface Fighter {
	scaled: Enemy["scaled"];
	progress: number;
	barrier: BarrierState;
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
	autoCast,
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
	const fightersRef = useRef<Fighter[]>([]);
	const nextSwingIndexRef = useRef(0);

	const resetForFreshFight = (group: EnemyGroup) => {
		fightersRef.current = group.map(({ scaled }) => ({
			scaled,
			progress: 0,
			barrier: makeBarrierState(scaled.barrier),
		}));
		playerProgressRef.current = 0;
		nextSwingIndexRef.current = 0;
		leechHealAccRef.current = 0;
		lastLeechEventRef.current = 0;
	};

	const {
		mana,
		cooldowns,
		canCast,
		pay,
		refund,
		gainMana,
		refillMana,
		startVisit: startResources,
	} = useSkillResources({
		active,
		maxMana: stats.maxMana,
		manaRegen: stats.manaRegen,
	});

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
		startResources();
	}, [barrierRef, startResources]);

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
		const fighter = fightersRef.current[enemy.slot];
		if (fighter.barrier.max <= 0) return;
		fighter.barrier = tickBarrier(fighter.barrier, dt);
		const { current } = fighter.barrier;
		if (Math.floor(current) === Math.floor(enemy.currentBarrier)) return;
		commitEnemy({ ...enemy, currentBarrier: current });
	};

	const applyDamageToEnemy = (amount: number, slot: number) => {
		const fighter = fightersRef.current[slot];
		const { state: barrier, lifeOverflow } = damageBarrier(
			fighter.barrier,
			amount,
		);
		fighter.barrier = barrier;
		const snapshot = enemiesRef.current[slot];
		const updated: Enemy = {
			...snapshot,
			currentHp: Math.max(0, snapshot.currentHp - lifeOverflow),
			currentBarrier: barrier.current,
		};
		commitEnemy(updated);
		const overkill = Math.max(0, lifeOverflow - snapshot.currentHp);
		return { updated, hpDamage: lifeOverflow, overkill };
	};

	const killIfDead = (updated: Enemy) => {
		if (isAlive(updated)) return;
		applyHeal(stats.lifeOnKill);
		gainMana(stats.manaOnKill);
		resolveKill(updated);
	};

	const rollAgainst = (
		slot: number,
		swing: SwingProfile,
		extra: { multiplier?: number; alwaysCrit?: boolean } = {},
	) => {
		const enemy = enemiesRef.current[slot];
		return deps.rollPlayerSwing({
			swing,
			stats,
			defender: {
				armor: enemy.scaled.armor,
				evasion: enemy.scaled.evasion,
				accuracy: enemy.scaled.accuracy,
				level: enemy.level,
				resistances: enemy.scaled.resistances,
			},
			...extra,
		});
	};

	const pushMiss = (slot: number) => {
		pushEvent({
			amount: 0,
			target: "enemy",
			enemySlot: slot,
			isCrit: false,
			isMiss: true,
		});
		deps.playSfx("combat/errarHit.wav", {
			volume: 0.25,
			pitchVariance: 0.1,
			exclusive: true,
		});
	};

	const leechFrom = (physical: number) => {
		if (stats.lifeLeechPercent <= 0 || physical <= 0) return;
		const inst = createLeechInstance(physical, stats.lifeLeechPercent);
		if (inst) leechRef.current.push(inst);
	};

	const applyOnHit = () => {
		applyHeal(stats.lifeGainOnHit);
		gainMana(stats.manaGainOnHit);
	};

	const playerSwingTurn = ({ slot }: Enemy) => {
		const swing = stats.swings[nextSwingIndexRef.current % stats.swings.length];
		nextSwingIndexRef.current =
			(nextSwingIndexRef.current + 1) % stats.swings.length;

		const result = rollAgainst(slot, swing);
		if (result.isMiss || result.amount <= 0) {
			pushMiss(slot);
			return;
		}

		const { updated } = applyDamageToEnemy(result.amount, slot);
		pushEvent({
			amount: result.amount,
			target: "enemy",
			enemySlot: slot,
			isCrit: result.isCrit,
			weaponType: swing.weaponType,
		});
		deps.playPlayerSwingSfx(swing.weaponType);
		leechFrom(result.breakdown.physical);
		applyOnHit();
		killIfDead(updated);
	};

	const pushBack = (slot: number, amount: number) => {
		const enemy = enemiesRef.current[slot];
		if (!isAlive(enemy)) return;
		const fighter = fightersRef.current[slot];
		fighter.progress = Math.max(-amount, fighter.progress - amount);
		commitEnemy({ ...enemy, staggered: fighter.progress < 0 });
	};

	const strikeWithSkill = (
		skill: SkillProfile,
		slot: number,
		multiplier: number,
	) => {
		const result = rollAgainst(slot, skill.swing, {
			multiplier,
			alwaysCrit: skill.alwaysCrit,
		});
		if (result.isMiss || result.amount <= 0) {
			pushMiss(slot);
			return { overkill: 0, landed: false };
		}
		const { updated, overkill } = applyDamageToEnemy(result.amount, slot);
		pushEvent({
			amount: result.amount,
			target: "enemy",
			enemySlot: slot,
			isCrit: result.isCrit,
			skillId: skill.id,
		});
		leechFrom(result.breakdown.physical);
		if (skill.pushback) pushBack(slot, skill.pushback);
		killIfDead(updated);
		return { overkill, landed: true };
	};

	const cast = (skill: SkillProfile) => {
		if (!canCast(skill)) return;
		let landed = false;
		let killed = false;
		pay(skill);
		castPattern(skill.pattern, targetSlotRef.current, {
			group: () => enemiesRef.current,
			strike: (slot, multiplier) => {
				const hit = strikeWithSkill(skill, slot, multiplier);
				landed ||= hit.landed;
				killed ||= !isAlive(enemiesRef.current[slot]);
				return hit;
			},
			carry: (slot, amount) => {
				const { updated, overkill } = applyDamageToEnemy(amount, slot);
				pushEvent({
					amount: Math.round(amount),
					target: "enemy",
					enemySlot: slot,
					skillId: skill.id,
				});
				killIfDead(updated);
				return { overkill };
			},
		});
		deps.playPlayerSwingSfx(skill.swing.weaponType);
		if (landed) applyOnHit();
		if (killed && skill.refundOnKill) refund(skill);
	};

	const beginFight = () => {
		const group = enemiesRef.current;
		const started = fightersRef.current.map((fighter) => fighter.scaled);
		if (!isSameFight(started, group)) resetForFreshFight(group);
	};

	const castSkill = (id: SkillId) => {
		if (!active || !isEngaged || deadRef.current) return;
		if (isCleared(enemiesRef.current)) return;
		const skill = stats.skills.find((s) => s.id === id);
		if (!skill) return;
		beginFight();
		cast(skill);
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

	const autoCastTurn = () => {
		for (const skill of stats.skills) {
			if (isCleared(enemiesRef.current)) return;
			if (autoCast.has(skill.id)) cast(skill);
		}
	};

	const enemyTurn = (slot: number, dt: number) => {
		const enemy = enemiesRef.current[slot];
		if (deadRef.current || !isAlive(enemy)) return;
		const fighter = fightersRef.current[slot];
		fighter.progress += dt * enemy.scaled.attackSpeed;
		if (enemy.staggered && fighter.progress >= 0) {
			commitEnemy({ ...enemy, staggered: false });
		}
		if (fighter.progress < 1) return;
		fighter.progress -= 1;
		enemySwingTurn(enemy);
	};

	useTicker(active && isEngaged && enemies.length > 0, TICK_INTERVAL_MS, () => {
		if (deadRef.current) return;
		const group = enemiesRef.current;
		if (isCleared(group)) return;
		beginFight();

		const dt = TICK_INTERVAL_MS / 1000;
		tickLeech(dt);
		for (const enemy of group.filter(isAlive)) tickEnemyBarrier(enemy, dt);

		autoCastTurn();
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
		mana,
		cooldowns,
		castSkill,
		refillMana,
		playerHp,
		drinkPotion,
		restoreToFull,
		vitalsForKill,
		forgetSyncedVitals,
		startVisit,
	};
}

export type { BarrierState };
