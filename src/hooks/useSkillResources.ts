import { useCallback, useLayoutEffect, useRef, useState } from "react";

import { SKILL_IDS, type SkillId } from "#/game/skills/data";
import type { SkillProfile } from "#/game/skills/profile";
import { typedKeys } from "#/game/typed-object";

import { useTicker } from "./useTicker";

const RESOURCE_TICK_MS = 100;

export type Cooldowns = Partial<Record<SkillId, number>>;

function elapsed(cooldowns: Cooldowns, ms: number) {
	const next = { ...cooldowns };
	for (const id of typedKeys(cooldowns)) {
		const left = (cooldowns[id] ?? 0) - ms;
		if (left > 0) next[id] = left;
		else delete next[id];
	}
	return next;
}

const secondsOf = (ms: number | undefined) => Math.ceil((ms ?? 0) / 1000);

function sameSeconds(a: Cooldowns, b: Cooldowns): boolean {
	return SKILL_IDS.every((id) => secondsOf(a[id]) === secondsOf(b[id]));
}

export function useSkillResources({
	active,
	maxMana,
	manaRegen,
}: {
	active: boolean;
	maxMana: number;
	manaRegen: number;
}) {
	const [mana, setMana] = useState(maxMana);
	const manaRef = useRef(maxMana);
	const maxManaRef = useRef(maxMana);
	const [cooldowns, setCooldowns] = useState<Cooldowns>({});
	const cooldownsRef = useRef<Cooldowns>(cooldowns);
	useLayoutEffect(() => {
		const wasFull = manaRef.current >= maxManaRef.current;
		maxManaRef.current = maxMana;
		manaRef.current = wasFull ? maxMana : Math.min(manaRef.current, maxMana);
	}, [maxMana]);

	const commitMana = useCallback((value: number) => {
		manaRef.current = Math.max(0, Math.min(maxManaRef.current, value));
		setMana(Math.floor(manaRef.current));
	}, []);

	const commitCooldowns = useCallback((next: Cooldowns) => {
		cooldownsRef.current = next;
		setCooldowns((shown) => (sameSeconds(shown, next) ? shown : next));
	}, []);

	const gainMana = useCallback(
		(amount: number) => commitMana(manaRef.current + amount),
		[commitMana],
	);

	const refillMana = useCallback(
		() => commitMana(maxManaRef.current),
		[commitMana],
	);

	const startVisit = useCallback(() => {
		refillMana();
		commitCooldowns({});
	}, [commitCooldowns, refillMana]);

	const canCast = useCallback(
		(skill: SkillProfile) =>
			manaRef.current >= skill.manaCost &&
			cooldownsRef.current[skill.id] === undefined,
		[],
	);

	const pay = useCallback(
		(skill: SkillProfile) => {
			commitMana(manaRef.current - skill.manaCost);
			commitCooldowns({
				...cooldownsRef.current,
				[skill.id]: skill.cooldownMs,
			});
		},
		[commitCooldowns, commitMana],
	);

	const refund = useCallback(
		(skill: SkillProfile) => {
			gainMana(skill.manaCost);
			const { [skill.id]: _, ...rest } = cooldownsRef.current;
			commitCooldowns(rest);
		},
		[commitCooldowns, gainMana],
	);

	useTicker(active, RESOURCE_TICK_MS, () => {
		gainMana((manaRegen * RESOURCE_TICK_MS) / 1000);
		if (Object.keys(cooldownsRef.current).length > 0) {
			commitCooldowns(elapsed(cooldownsRef.current, RESOURCE_TICK_MS));
		}
	});

	return {
		mana: Math.min(mana, maxMana),
		cooldowns,
		canCast,
		pay,
		refund,
		gainMana,
		refillMana,
		startVisit,
	};
}

export type SkillResources = ReturnType<typeof useSkillResources>;
