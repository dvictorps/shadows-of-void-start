import { BASE_CRIT_MULTIPLIER } from "../combat/constants";
import { pathIncrease } from "./path-increase";
import type { ComputedCharacterStats, SwingProfile } from "./types";

export interface DamageRange {
	min: number;
	max: number;
}

export function damageRange(
	stats: ComputedCharacterStats,
	swing: SwingProfile,
): DamageRange {
	const inc = stats.increased;
	const isSpell = stats.path === "spell";
	const pathBonus = pathIncrease(stats, swing);
	const perElement = new Map([
		["cold", inc.cold],
		["fire", inc.fire],
		["lightning", inc.lightning],
		["void", inc.void],
	]);
	const elementFactor = (element: string) =>
		1 +
		((perElement.get(element.toLowerCase()) ?? 0) +
			inc.elementalGlobal +
			(isSpell ? 0 : inc.elementalWithAttacks) +
			pathBonus) /
			100;
	const gain = stats.gainAsExtraSpell;
	const gainFactor = isSpell
		? 1 + (gain.cold + gain.fire + gain.lightning + gain.void) / 100
		: 1;
	const total = (end: "min" | "max") =>
		gainFactor *
		swing.elementalDamage.reduce(
			(sum, e) => sum + e[end] * elementFactor(e.element),
			swing.physicalDamage[end] * (1 + (inc.physical + pathBonus) / 100),
		);
	return { min: total("min"), max: total("max") };
}

export function estimateDps(stats: ComputedCharacterStats): number {
	if (stats.swings.length === 0) return 0;
	const avgPerSwing =
		stats.swings.reduce((sum, swing) => {
			const { min, max } = damageRange(stats, swing);
			return sum + (min + max) / 2;
		}, 0) / stats.swings.length;
	const avgCrit =
		stats.swings.reduce(
			(sum, s) =>
				sum +
				Math.min(
					100,
					s.baseCritChance * (1 + stats.increased.criticalChance / 100),
				),
			0,
		) / stats.swings.length;
	const critMult = (BASE_CRIT_MULTIPLIER + stats.bonusCritMultiplier) / 100;
	const critFactor = 1 + (avgCrit / 100) * critMult;

	return Math.round(avgPerSwing * stats.tickRate * critFactor);
}
