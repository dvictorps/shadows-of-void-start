import { chance, pickRandom, type Rng } from "../../lib/rng";
import {
	type BarrierState,
	damageBarrier,
	makeBarrierState,
	tickBarrier,
} from "../combat/barrier";
import {
	MAX_POTIONS,
	POTION_DROP_CHANCE,
	POTION_HEAL_FRACTION,
	VICTORY_DELAY_MS,
} from "../combat/constants";
import { rollEnemyAttack, rollPlayerSwing } from "../combat/damage";
import { isAlive, isCleared, lineUp, pickTarget } from "../combat/group";
import {
	createLeechInstance,
	type LeechInstance,
	tickLeechInstances,
} from "../combat/leech";
import type { Enemy } from "../combat/types";
import { rollMonsterLevel } from "../loot/drops";
import {
	applyMonsterMods,
	findMonster,
	type MonsterId,
	type MonsterRarity,
	modCountForRarity,
	rollMonsterMods,
	rollMonsterRarity,
	scaleMonsterStats,
} from "../monsters";
import { applyXpGain } from "../progression/levels";
import { castPattern } from "../skills/cast";
import type { SkillId } from "../skills/data";
import type { SkillProfile } from "../skills/profile";
import type { ComputedCharacterStats, SwingProfile } from "../stats/types";
import { rollAmbushRarity } from "../world/encounter-schedule";
import type { ZoneContext } from "../world/zone-context";
import { rollZoneRoute } from "../world/zone-route";

const DT = 0.05;
const POTION_THRESHOLD = 0.45;
const VICTORY_SECONDS = VICTORY_DELAY_MS / 1000;
const MAX_FIGHT_SECONDS = 300;

export interface RunResult {
	died: boolean;
	diedInAmbush: boolean;
	diedToMiniboss: boolean;
	kills: number;
	potionsUsed: number;
	seconds: number;
}

interface Hero {
	hp: number;
	mana: number;
	barrier: BarrierState;
	potions: number;
	leech: LeechInstance[];
	cooldowns: Map<SkillId, number>;
}

export interface RunOptions {
	stats: ComputedCharacterStats;
	zone: ZoneContext;
	potions: number;
	level: number;
	useSkills: boolean;
	rng: Rng;
}

function spawn(
	id: MonsterId,
	rarity: MonsterRarity,
	zoneLevel: number,
	rng: Rng,
): Enemy[] {
	const def = findMonster(id);
	if (!def) return [];
	const level = rollMonsterLevel(zoneLevel, rng);
	const mods = rollMonsterMods(modCountForRarity(rarity), rng);
	const scaled = applyMonsterMods(scaleMonsterStats(def, level), mods);
	return [
		{
			slot: 0,
			def,
			currentHp: scaled.hp,
			currentBarrier: scaled.barrier,
			level,
			rarity,
			mods,
			scaled,
			nameSeed: { primary: 0, secondary: 0, epithet: 0 },
		},
	];
}

class Fight {
	private readonly progress: number[];
	private readonly barriers: BarrierState[];
	private playerProgress = 0;
	private swingIndex = 0;
	group: Enemy[];
	seconds = 0;
	potionsUsed = 0;
	private readonly hero: Hero;
	private readonly options: RunOptions;

	constructor(hero: Hero, options: RunOptions, group: readonly Enemy[]) {
		this.hero = hero;
		this.options = options;
		this.group = [...lineUp(group)];
		this.progress = group.map(() => 0);
		this.barriers = group.map((e) => makeBarrierState(e.scaled.barrier));
	}

	private hurt(slot: number, amount: number) {
		const { state, lifeOverflow } = damageBarrier(this.barriers[slot], amount);
		this.barriers[slot] = state;
		const before = this.group[slot];
		const overkill = Math.max(0, lifeOverflow - before.currentHp);
		this.group[slot] = {
			...before,
			currentHp: Math.max(0, before.currentHp - lifeOverflow),
		};
		const { stats } = this.options;
		if (isAlive(before) && !isAlive(this.group[slot])) {
			this.heal(stats.lifeOnKill);
			this.gainMana(stats.manaOnKill);
		}
		return { overkill };
	}

	private heal(amount: number) {
		this.hero.hp = Math.min(this.options.stats.maxLife, this.hero.hp + amount);
	}

	private gainMana(amount: number) {
		this.hero.mana = Math.min(
			this.options.stats.maxMana,
			this.hero.mana + amount,
		);
	}

	private roll(
		slot: number,
		swing: SwingProfile,
		extra: { multiplier?: number; alwaysCrit?: boolean } = {},
	) {
		const { scaled, level } = this.group[slot];
		const { stats, rng } = this.options;
		return rollPlayerSwing({
			swing,
			stats,
			defender: { ...scaled, level },
			rng,
			...extra,
		});
	}

	private land(slot: number, swing: SwingProfile, extra = {}) {
		const hit = this.roll(slot, swing, extra);
		if (hit.isMiss) return { overkill: 0 };
		const { stats } = this.options;
		const leech = createLeechInstance(
			hit.breakdown.physical,
			stats.lifeLeechPercent,
		);
		if (leech) this.hero.leech.push(leech);
		return this.hurt(slot, hit.amount);
	}

	private cast(skill: SkillProfile) {
		const { hero } = this;
		if (hero.mana < skill.manaCost || hero.cooldowns.has(skill.id)) return;
		hero.mana -= skill.manaCost;
		hero.cooldowns.set(skill.id, skill.cooldownMs / 1000);
		let killed = false;
		castPattern(skill.pattern, null, {
			group: () => this.group,
			strike: (slot, multiplier) => {
				const result = this.land(slot, skill.swing, {
					multiplier,
					alwaysCrit: skill.alwaysCrit,
				});
				if (skill.pushback) {
					this.progress[slot] = Math.max(
						-skill.pushback,
						this.progress[slot] - skill.pushback,
					);
				}
				killed ||= !isAlive(this.group[slot]);
				return result;
			},
			carry: (slot, amount) => this.hurt(slot, amount),
		});
		if (killed && skill.refundOnKill) {
			hero.cooldowns.delete(skill.id);
			this.gainMana(skill.manaCost);
		}
		this.heal(this.options.stats.lifeGainOnHit);
		this.gainMana(this.options.stats.manaGainOnHit);
	}

	private playerTurn() {
		const { stats } = this.options;
		this.playerProgress += DT * stats.tickRate;
		if (this.playerProgress < 1) return;
		this.playerProgress -= 1;
		const target = pickTarget(this.group, null);
		if (!target) return;
		const swing = stats.swings[this.swingIndex % stats.swings.length];
		this.swingIndex += 1;
		this.land(target.slot, swing);
		this.heal(stats.lifeGainOnHit);
		this.gainMana(stats.manaGainOnHit);
	}

	private enemyTurn(slot: number) {
		const enemy = this.group[slot];
		if (!isAlive(enemy)) return;
		this.progress[slot] += DT * enemy.scaled.attackSpeed;
		if (this.progress[slot] < 1) return;
		this.progress[slot] -= 1;
		const { stats, rng } = this.options;
		const { scaled } = enemy;
		const hit = rollEnemyAttack({
			enemyAccuracy: scaled.accuracy,
			physicalDamage: scaled.physicalDamage,
			elementalDamage: scaled.elementalDamage,
			enemyCriticalChance: scaled.criticalChance,
			enemyCriticalMultiplier: scaled.criticalMultiplier,
			enemyGainAsExtra: scaled.gainAsExtraDamage,
			defender: { ...stats, level: enemy.level },
			rng,
		});
		if (hit.isMiss) return;
		const { state, lifeOverflow } = damageBarrier(
			this.hero.barrier,
			hit.amount,
		);
		this.hero.barrier = state;
		this.hero.hp -= lifeOverflow;
		if (stats.thorns > 0) this.hurt(slot, stats.thorns);
	}

	private drinkIfLow() {
		const { maxLife } = this.options.stats;
		if (this.hero.hp > maxLife * POTION_THRESHOLD) return;
		if (this.hero.hp <= 0 || this.hero.potions <= 0) return;
		this.hero.potions -= 1;
		this.potionsUsed += 1;
		this.heal(maxLife * POTION_HEAL_FRACTION);
	}

	run(): void {
		while (
			this.hero.hp > 0 &&
			!isCleared(this.group) &&
			this.seconds < MAX_FIGHT_SECONDS
		) {
			this.seconds += DT;
			pass(this.hero, this.options.stats, DT);
			this.barriers.forEach((b, i) => {
				this.barriers[i] = tickBarrier(b, DT);
			});
			if (this.options.useSkills) {
				for (const skill of this.options.stats.skills) this.cast(skill);
			}
			this.playerTurn();
			for (const { slot } of this.group) this.enemyTurn(slot);
			this.drinkIfLow();
		}
	}
}

function pass(hero: Hero, stats: ComputedCharacterStats, seconds: number) {
	hero.mana = Math.min(stats.maxMana, hero.mana + stats.manaRegen * seconds);
	const { healed, instances } = tickLeechInstances(
		hero.leech,
		seconds,
		stats.maxLife,
	);
	hero.leech = instances;
	hero.hp = Math.min(
		stats.maxLife,
		hero.hp + stats.lifeRegen * seconds + healed,
	);
	hero.barrier = tickBarrier(hero.barrier, seconds);
	for (const [id, left] of hero.cooldowns) {
		if (left <= seconds) hero.cooldowns.delete(id);
		else hero.cooldowns.set(id, left - seconds);
	}
}

export function simulateZoneRun(options: RunOptions): RunResult {
	const { stats, zone, rng } = options;
	const plan = zone.encounterPlan;
	const level = zone.level ?? 1;
	const hero: Hero = {
		hp: stats.maxLife,
		mana: stats.maxMana,
		barrier: makeBarrierState(stats.maxBarrier),
		potions: options.potions,
		leech: [],
		cooldowns: new Map(),
	};
	const result: RunResult = {
		died: false,
		diedInAmbush: false,
		diedToMiniboss: false,
		kills: 0,
		potionsUsed: 0,
		seconds: 0,
	};
	let progress = { level: options.level, xp: 0 };
	const fight = (group: readonly Enemy[]) => {
		const battle = new Fight(hero, options, group);
		battle.run();
		result.seconds += battle.seconds + VICTORY_SECONDS;
		result.potionsUsed += battle.potionsUsed;
		const dead = battle.group.filter((e) => !isAlive(e)).length;
		result.kills += dead;
		const xp = battle.group.reduce(
			(sum, e) => sum + (isAlive(e) ? 0 : e.scaled.xpReward),
			0,
		);
		const gain = applyXpGain(progress.level, progress.xp, xp);
		if (gain.levelsGained > 0 && hero.hp > 0) {
			hero.hp = stats.maxLife;
			hero.mana = stats.maxMana;
			hero.barrier = makeBarrierState(stats.maxBarrier);
		}
		progress = { level: gain.level, xp: gain.xp };
		for (let i = 0; i < dead; i++) {
			if (hero.potions < MAX_POTIONS && chance(POTION_DROP_CHANCE, rng)) {
				hero.potions += 1;
			}
		}
		pass(hero, stats, VICTORY_SECONDS);
		return hero.hp > 0 && isCleared(battle.group);
	};

	const { stops } = rollZoneRoute(
		{
			plan,
			budgetMs: plan.calmariaBudgetSeconds * 1000,
			campThresholdsMs: [],
			monsterPool: zone.monsterPool,
		},
		rng,
	);
	let walkedMs = 0;
	for (const stop of stops) {
		const walk = Math.max(0, stop.atMs - walkedMs) / 1000;
		walkedMs = stop.atMs;
		pass(hero, stats, walk);
		result.seconds += walk;
		if (stop.kind === "camp") continue;
		if (stop.kind === "encounter") {
			const group = stop.monsters.flatMap((id) =>
				spawn(
					id,
					stop.ambush
						? rollAmbushRarity(plan.ambushes?.magicChance ?? 0, rng)
						: rollMonsterRarity(rng),
					level,
					rng,
				),
			);
			if (fight(group)) continue;
			return { ...result, died: true, diedInAmbush: stop.ambush };
		}
		const pick = (rarity: MonsterRarity) => {
			const id = pickRandom(zone.monsterPool, rng);
			return id ? spawn(id, rarity, level, rng) : [];
		};
		const companion = chance(plan.minibossCompanionChance ?? 0, rng)
			? pick("normal")
			: [];
		if (!fight([...pick("rare"), ...companion])) {
			return { ...result, died: true, diedToMiniboss: true };
		}
	}
	return result;
}
