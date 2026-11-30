import { type EnemyGroup, isAlive, pickTarget } from "../combat/group";
import { SHARED_AREA_FACTOR, type SkillPattern } from "./data";

export interface CastField {
	group: () => EnemyGroup;
	strike: (slot: number, multiplier: number) => { overkill: number };
	carry: (slot: number, amount: number) => { overkill: number };
}

export function areaMultiplier(living: number): number {
	return living > 1 ? SHARED_AREA_FACTOR : 1;
}

function livingFrom(group: EnemyGroup, slot: number): EnemyGroup {
	return [
		...group.filter((e) => e.slot >= slot),
		...group.filter((e) => e.slot < slot),
	].filter(isAlive);
}

function spread(field: CastField, start: number, hits: number): void {
	let slot = start;
	for (let i = 0; i < hits; i++) {
		const next = livingFrom(field.group(), slot).at(0);
		if (!next) return;
		field.strike(next.slot, 1);
		slot = next.slot + 1;
	}
}

function strikeAndCarry(field: CastField, start: number): void {
	let { overkill } = field.strike(start, 1);
	let slot = start;
	while (overkill > 0) {
		const next = livingFrom(field.group(), slot).at(0);
		if (!next) return;
		slot = next.slot;
		overkill = field.carry(slot, overkill).overkill;
	}
}

export function castPattern(
	pattern: SkillPattern,
	chosenSlot: number | null,
	field: CastField,
): number | null {
	const target = pickTarget(field.group(), chosenSlot);
	if (!target) return null;
	switch (pattern.kind) {
		case "single":
			field.strike(target.slot, 1);
			break;
		case "area": {
			const living = field.group().filter(isAlive);
			const multiplier = areaMultiplier(living.length);
			for (const { slot } of living) field.strike(slot, multiplier);
			break;
		}
		case "spread":
			spread(field, target.slot, pattern.hits);
			break;
		case "carry":
			strikeAndCarry(field, target.slot);
			break;
	}
	return target.slot;
}
