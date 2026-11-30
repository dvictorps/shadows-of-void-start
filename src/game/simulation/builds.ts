import type { Rng } from "../../lib/rng";
import { CLASS_DEFINITIONS } from "../classes/data";
import type { CharacterClassId } from "../classes/types";
import {
	EQUIPMENT_TEMPLATES,
	type EquipmentTemplate,
} from "../items/data/templates";
import { generateItem } from "../items/generator";
import {
	findStarterItem,
	STARTER_CHESTPLATE_BY_CLASS,
	STARTER_OFFHAND_BY_CLASS,
	STARTER_WEAPON_BY_CLASS,
} from "../items/starter-gear";
import type { GeneratedItem, ItemRarity } from "../items/types";
import type { ArmorType, WeaponType } from "../items/types/base";
import { computeCharacterStats } from "../stats/compute";
import type {
	ComputedCharacterStats,
	EquippedItem,
	EquippedSlot,
} from "../stats/types";

export interface Build {
	name: string;
	classId: CharacterClassId;
	weapon: WeaponType;
	offhand: "shield" | "tome" | "quiver" | "weapon" | null;
	armor: ArmorType;
}

export const BUILDS: readonly Build[] = [
	{
		name: "sword + shield",
		classId: "warrior",
		weapon: "sword",
		offhand: "shield",
		armor: "plate",
	},
	{
		name: "mace + shield",
		classId: "warrior",
		weapon: "mace",
		offhand: "shield",
		armor: "plate",
	},
	{
		name: "2H axe",
		classId: "warrior",
		weapon: "twoHandedAxe",
		offhand: null,
		armor: "plate",
	},
	{
		name: "two daggers",
		classId: "rogue",
		weapon: "dagger",
		offhand: "weapon",
		armor: "leather",
	},
	{
		name: "bow",
		classId: "rogue",
		weapon: "bow",
		offhand: "quiver",
		armor: "leather",
	},
	{
		name: "wand + tome",
		classId: "mage",
		weapon: "wand",
		offhand: "tome",
		armor: "silk",
	},
	{
		name: "staff",
		classId: "mage",
		weapon: "staff",
		offhand: null,
		armor: "silk",
	},
];

type Wanted = (template: EquipmentTemplate) => boolean;

function forge(
	wanted: Wanted,
	level: number,
	rarity: ItemRarity,
	rng: Rng,
): GeneratedItem | null {
	const template = EQUIPMENT_TEMPLATES.filter(
		(t) => wanted(t) && t.dropLevel <= level,
	)
		.toSorted((a, b) => a.dropLevel - b.dropLevel)
		.at(-1);
	if (!template) return null;
	const item = generateItem(
		{ rarity, itemLevel: level, templateId: template.id },
		rng,
	);
	return { ...item, requirements: undefined };
}

function slotsOf(build: Build): [EquippedSlot, Wanted][] {
	const weapon: Wanted = (t) => t.weaponType === build.weapon;
	const armor =
		(type: string): Wanted =>
		(t) =>
			t.equipmentType === type && t.armorType === build.armor;
	const jewel =
		(type: string): Wanted =>
		(t) =>
			t.equipmentType === type;
	const offhands = {
		weapon,
		shield: (t: EquipmentTemplate) =>
			t.equipmentType === "offhand" && t.armorType === "plate",
		tome: jewel("tome"),
		quiver: jewel("quiver"),
	};
	return [
		["weapon", weapon],
		...(build.offhand
			? [["offhand", offhands[build.offhand]] satisfies [EquippedSlot, Wanted]]
			: []),
		["helmet", armor("helmet")],
		["chestplate", armor("chestplate")],
		["boots", armor("boots")],
		["gloves", armor("gloves")],
		["amulet", jewel("amulet")],
		["belt", jewel("belt")],
		["ring1", jewel("ring")],
		["ring2", jewel("ring")],
	];
}

export function buildStats(
	build: Build,
	level: number,
	rarity: ItemRarity,
	rng: Rng,
): ComputedCharacterStats {
	const equippedItems: EquippedItem[] = slotsOf(build).flatMap(
		([slot, wanted]) => {
			const item = forge(wanted, level, rarity, rng);
			return item ? [{ slot, item }] : [];
		},
	);
	return computeCharacterStats({
		classDef: CLASS_DEFINITIONS[build.classId],
		level,
		equippedItems,
	});
}

export function starterStats(
	classId: CharacterClassId,
): ComputedCharacterStats {
	const picks: [EquippedSlot, string | undefined][] = [
		["weapon", STARTER_WEAPON_BY_CLASS[classId]],
		["offhand", STARTER_OFFHAND_BY_CLASS[classId]],
		["chestplate", STARTER_CHESTPLATE_BY_CLASS[classId]],
	];
	return computeCharacterStats({
		classDef: CLASS_DEFINITIONS[classId],
		level: 1,
		equippedItems: picks.flatMap(([slot, id]) => {
			const item = id ? findStarterItem(id) : null;
			return item ? [{ slot, item }] : [];
		}),
	});
}
