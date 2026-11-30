import { MAX_CAMP_KITS, MAX_POTIONS } from "../combat/constants";
import { hasOwnKey } from "../typed-object";

export type VendorProductId = "potion" | "teleport_stone" | "camp_kit";

export type VendorCounterField = "potions" | "teleportStones" | "campKits";

export interface VendorProduct {
	id: VendorProductId;
	priceRubys: number;
	emoji: string;
	icon?: string;
	counterField: VendorCounterField;
	cap?: number;
}

const POTION: VendorProduct = {
	id: "potion",
	priceRubys: 10,
	emoji: "🧪",
	icon: "/assets/sprites/ui/pocaoCura.png",
	counterField: "potions",
	cap: MAX_POTIONS,
};

const TELEPORT_STONE: VendorProduct = {
	id: "teleport_stone",
	priceRubys: 40,
	emoji: "🪨",
	icon: "/assets/sprites/ui/pedraTeleporte.png",
	counterField: "teleportStones",
};

const CAMP_KIT: VendorProduct = {
	id: "camp_kit",
	priceRubys: 60,
	emoji: "🏕️",
	counterField: "campKits",
	cap: MAX_CAMP_KITS,
};

export const VENDOR_PRODUCTS = {
	potion: POTION,
	teleport_stone: TELEPORT_STONE,
	camp_kit: CAMP_KIT,
} satisfies Record<VendorProductId, VendorProduct>;

export function findVendorProduct(id: string): VendorProduct | null {
	return hasOwnKey(VENDOR_PRODUCTS, id) ? VENDOR_PRODUCTS[id] : null;
}
