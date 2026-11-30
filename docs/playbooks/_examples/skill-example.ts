import type { SkillDefinition } from "#/game/skills/data";

export const EXAMPLE_SKILL: SkillDefinition = {
	// The id must exist in SKILL_IDS and be listed for a weapon in WEAPON_SKILLS.
	id: "cleave",
	pattern: { kind: "carry" },
	// 180% of the weapon's damage at level 1, 230% at the level cap.
	power: { kind: "attack", atLevel1: 1.8, atCap: 2.3 },
	// Grows 2% per level (skillManaCost).
	manaCost: 20,
	cooldownMs: 8000,
};
