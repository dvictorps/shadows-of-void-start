import { findClassDefinition } from "../classes/data";
import { computeCharacterStats } from "./compute";
import type { EquippedItem } from "./types";

export interface StatCache {
	cachedMaxLife: number;
	cachedMaxBarrier: number;
	cachedMagicFind: number;
	cachedMovementSpeed: number;
}

export interface StatCacheSource {
	classId: string;
	level: number;
}

export function computeStatCache(
	character: StatCacheSource,
	equippedItems: EquippedItem[],
): StatCache {
	const stats = computeCharacterStats({
		classDef: findClassDefinition(character.classId),
		level: character.level,
		equippedItems,
	});
	return {
		cachedMaxLife: stats.maxLife,
		cachedMaxBarrier: stats.maxBarrier,
		cachedMagicFind: stats.magicFind,
		cachedMovementSpeed: stats.movementSpeed,
	};
}
