import type { ComputedCharacterStats, SwingProfile } from "./types";

export function pathIncrease(
	stats: Pick<ComputedCharacterStats, "path" | "increased">,
	swing: Pick<SwingProfile, "weaponType"> | undefined,
): number {
	if (stats.path === "spell") return stats.increased.spell;
	if (stats.path === "attack" && swing?.weaponType !== "bow") {
		return stats.increased.melee;
	}
	return 0;
}
