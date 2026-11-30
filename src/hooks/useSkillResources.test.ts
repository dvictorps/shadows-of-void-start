// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildSkillProfiles } from "#/game/skills/profile";

import { makeStats } from "./combat-test-fixtures";
import { useAutoCast } from "./useAutoCast";
import { useSkillResources } from "./useSkillResources";

const SWING = { ...makeStats().swings[0], weaponType: "axe" as const };
const [CLEAVE] = buildSkillProfiles(SWING, 1, {
	fire: 0,
	cold: 0,
	lightning: 0,
});

const PROPS = { active: true, maxMana: 60, manaRegen: 2 };

function setup(props = PROPS) {
	const hook = renderHook((p: typeof props) => useSkillResources(p), {
		initialProps: props,
	});
	return {
		...hook,
		run: (fn: (r: ReturnType<typeof useSkillResources>) => void) =>
			act(() => fn(hook.result.current)),
		wait: (ms: number) =>
			act(() => {
				vi.advanceTimersByTime(ms);
			}),
	};
}

beforeEach(() => {
	vi.useFakeTimers();
	window.localStorage.clear();
});
afterEach(() => {
	vi.useRealTimers();
});

describe("useSkillResources", () => {
	it("starts full, pays the cost and regenerates up to the cap", () => {
		const h = setup();
		expect(h.result.current.mana).toBe(60);
		h.run((r) => r.pay(CLEAVE));
		expect(h.result.current.mana).toBe(40);
		h.wait(5050);
		expect(h.result.current.mana).toBe(50);
		h.wait(60_000);
		expect(h.result.current.mana).toBe(60);
	});

	it("blocks a cast on cooldown until it ends", () => {
		const h = setup();
		h.run((r) => r.pay(CLEAVE));
		expect(h.result.current.canCast(CLEAVE)).toBe(false);
		h.wait(CLEAVE.cooldownMs);
		expect(h.result.current.canCast(CLEAVE)).toBe(true);
		expect(h.result.current.cooldowns).toEqual({});
	});

	it("blocks a cast without mana", () => {
		const h = setup({ active: true, maxMana: 10, manaRegen: 0 });
		expect(h.result.current.canCast(CLEAVE)).toBe(false);
	});

	it("refunds the mana and the cooldown", () => {
		const h = setup();
		h.run((r) => r.pay(CLEAVE));
		h.run((r) => r.refund(CLEAVE));
		expect(h.result.current.mana).toBe(60);
		expect(h.result.current.canCast(CLEAVE)).toBe(true);
	});

	it("stands still while paused", () => {
		const h = setup();
		h.run((r) => r.pay(CLEAVE));
		h.rerender({ active: false, maxMana: 60, manaRegen: 2 });
		h.wait(10_000);
		expect(h.result.current.mana).toBe(40);
		expect(h.result.current.canCast(CLEAVE)).toBe(false);
	});

	it("starts a visit with full mana and no cooldown", () => {
		const h = setup();
		h.run((r) => r.pay(CLEAVE));
		h.run((r) => r.startVisit());
		expect(h.result.current.mana).toBe(60);
		expect(h.result.current.canCast(CLEAVE)).toBe(true);
	});

	it("stays full when the maximum grows, as after a level-up", () => {
		const h = setup({ active: true, maxMana: 60, manaRegen: 0 });
		h.run((r) => r.pay(CLEAVE));
		h.run((r) => r.refillMana());
		h.rerender({ active: true, maxMana: 80, manaRegen: 0 });
		h.wait(100);
		expect(h.result.current.mana).toBe(80);
	});

	it("only re-renders a cooldown when its shown second changes", () => {
		const h = setup();
		h.run((r) => r.pay(CLEAVE));
		const shown = h.result.current.cooldowns;
		h.wait(900);
		expect(h.result.current.cooldowns).toBe(shown);
		h.wait(200);
		expect(h.result.current.cooldowns).not.toBe(shown);
	});

	it("never shows more than a lowered maximum", () => {
		const h = setup();
		h.rerender({ active: true, maxMana: 30, manaRegen: 2 });
		expect(h.result.current.mana).toBe(30);
	});
});

describe("useAutoCast", () => {
	it("toggles a skill and remembers it", () => {
		const first = renderHook(() => useAutoCast());
		act(() => first.result.current.toggleAutoCast("cleave"));
		expect(first.result.current.autoCast.has("cleave")).toBe(true);
		const second = renderHook(() => useAutoCast());
		expect([...second.result.current.autoCast]).toEqual(["cleave"]);
		act(() => second.result.current.toggleAutoCast("cleave"));
		expect(second.result.current.autoCast.size).toBe(0);
	});

	it.each(["not json", '["noSuchSkill"]', "{}"])(
		"ignores a stored value it can't read: %s",
		(raw) => {
			window.localStorage.setItem("combat.autoCast", raw);
			const { result } = renderHook(() => useAutoCast());
			expect(result.current.autoCast.size).toBe(0);
		},
	);
});
