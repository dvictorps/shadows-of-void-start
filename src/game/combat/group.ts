import { MONSTER_RARITIES, type MonsterRarity } from "../monsters/types";
import type { Enemy } from "./types";

export type EnemyGroup = readonly Enemy[];

const rankOf = (enemy: Enemy) => MONSTER_RARITIES.indexOf(enemy.rarity);

export function lineUp(enemies: EnemyGroup): EnemyGroup {
	return enemies.map((enemy, slot) => ({ ...enemy, slot }));
}

export function isAlive(enemy: Enemy): boolean {
	return enemy.currentHp > 0;
}

export function isCleared(group: EnemyGroup): boolean {
	return !group.some(isAlive);
}

export function withEnemy(group: EnemyGroup, next: Enemy): EnemyGroup {
	return group.map((enemy) => (enemy.slot === next.slot ? next : enemy));
}

export function pickTarget(
	group: EnemyGroup,
	chosenSlot: number | null,
): Enemy | null {
	const alive = group.filter(isAlive);
	return alive.find((e) => e.slot === chosenSlot) ?? alive.at(0) ?? null;
}

export function hasRarity(
	group: EnemyGroup,
	...rarities: readonly MonsterRarity[]
): boolean {
	return group.some((enemy) => rarities.includes(enemy.rarity));
}

export function headlinerOf(group: EnemyGroup): Enemy | null {
	return group.reduce<Enemy | null>(
		(best, enemy) => (best && rankOf(best) >= rankOf(enemy) ? best : enemy),
		null,
	);
}

export function isSameFight(
	scaledAtStart: readonly Enemy["scaled"][],
	group: EnemyGroup,
): boolean {
	return (
		scaledAtStart.length === group.length &&
		group.every((enemy, i) => enemy.scaled === scaledAtStart[i])
	);
}
