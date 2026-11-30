// @vitest-environment jsdom

import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { Tooltip as TooltipPrimitive } from "radix-ui";
import type { ComponentProps } from "react";
import {
	afterAll,
	afterEach,
	beforeAll,
	describe,
	expect,
	it,
	vi,
} from "vitest";

import { narrow } from "#/components/dom-test-utils";
import { GRALFOR } from "#/game/bosses/gralfor";
import type { Enemy } from "#/game/combat/types";
import { MONSTERS } from "#/game/monsters";
import {
	translateCampLine,
	translateEnemyName,
	translateMonsterModDescription,
} from "#/game/world/i18n";
import { type EnemyOverrides, makeEnemy } from "#/hooks/combat-test-fixtures";
import type { DamageEvent } from "#/hooks/useDamageEvents";
import { setGlobalSfxVolume } from "#/lib/sfx";
import { m } from "#/paraglide/messages";

import type { SkillView } from "./combat-scene/skill-view";
import CombatScene, { type ConsumableKey } from "./CombatScene";

type Props = ComponentProps<typeof CombatScene>;

const ZONE_ID = "forest_starter";

function baseProps(): Props {
	return {
		zoneName: "Whispering Woods",
		zoneLevel: 2,
		state: "searching",
		isBossNode: false,
		rareIntroStage: null,
		bossIntroStage: null,
		enemies: [],
		targetSlot: null,
		onSelectTarget: vi.fn<Props["onSelectTarget"]>(),
		events: [],
		playerHp: 50,
		maxHp: 100,
		barrier: 0,
		maxBarrier: 0,
		xp: 30,
		xpNeeded: 120,
		mana: 60,
		maxMana: 60,
		skills: [],
		basicSpell: null,
		onCastSkill: vi.fn<Props["onCastSkill"]>(),
		onToggleAutoCast: vi.fn<Props["onToggleAutoCast"]>(),
		potions: 3,
		canUsePotion: true,
		onUsePotion: vi.fn<() => void>(),
		teleportStones: 2,
		canUseTeleportStone: true,
		onUseTeleportStone: vi.fn<() => void>(),
		ambushActive: false,
		onRetreat: vi.fn<() => void>(),
		bagCount: 0,
		onOpenBag: vi.fn<() => void>(),
		onConsumableHover: vi.fn<(key: ConsumableKey | null) => void>(),
		path: {
			route: {
				budgetMs: 10_000,
				tiles: 11,
				stops: [
					{
						kind: "encounter",
						tile: 4,
						atMs: 3500,
						monsters: ["goblin"],
						ambush: false,
					},
					{ kind: "exit", tile: 10, atMs: 9500 },
				],
			},
			routeSeed: 1,
			nextStopIndex: 0,
			elapsedMs: 2500,
		},
		onDismissMinibossModal: vi.fn<() => void>(),
		zoneId: ZONE_ID,
		safeZone: {
			campKits: 2,
			canCamp: true,
			onCamp: vi.fn<() => void>(),
			teleportStones: 1,
			canUseStone: true,
			onUseStone: vi.fn<() => void>(),
			onContinue: vi.fn<() => void>(),
		},
	};
}

function renderScene(overrides: Partial<Props> = {}) {
	let props: Props = { ...baseProps(), ...overrides };
	const result = render(<CombatScene {...props} />, {
		wrapper: TooltipPrimitive.Provider,
	});
	return {
		...result,
		get props() {
			return props;
		},
		section: () =>
			narrow(result.container.querySelector("section"), HTMLElement),
		update(next: Partial<Props>) {
			props = { ...props, ...next };
			result.rerender(<CombatScene {...props} />);
		},
	};
}

async function advance(ms: number, slice = 100) {
	for (let elapsed = 0; elapsed < ms; elapsed += slice) {
		await act(async () => {
			await vi.advanceTimersByTimeAsync(slice);
		});
	}
}

const SETTLE_MS = 800;

const zonePath = () => screen.queryByRole("img", { name: m.zone_path_aria() });

function goblin(overrides: EnemyOverrides = {}): Enemy {
	return makeEnemy(20, {
		def: MONSTERS.goblin,
		currentHp: 12,
		level: 3,
		...overrides,
	});
}

function gralfor(overrides: EnemyOverrides = {}): Enemy {
	return makeEnemy(300, {
		def: GRALFOR.template,
		rarity: "unique",
		level: GRALFOR.level,
		...overrides,
	});
}

let eventSeq = 0;
function ev(overrides: Partial<DamageEvent>): DamageEvent {
	eventSeq += 1;
	return { id: `ev-${eventSeq}`, amount: 7, target: "enemy", ...overrides };
}

function nameplate(enemy: Enemy) {
	return narrow(
		screen.getAllByText(m.level_short({ level: enemy.level }))[0].parentElement,
		HTMLElement,
	);
}
function hpBar(enemy: Enemy) {
	const text = screen.getByText(
		`${Math.ceil(enemy.currentHp)} / ${enemy.scaled.hp}`,
	);
	return narrow(text.parentElement?.parentElement, HTMLElement);
}
function spriteHoverTarget(enemy: Enemy) {
	const sprite = screen.getByRole("img", { name: translateEnemyName(enemy) });
	return narrow(sprite.parentElement?.parentElement, HTMLElement);
}
function healthGlobeArea() {
	return narrow(
		screen.getByRole("img", { name: m.health_globe_aria() }).parentElement,
		HTMLElement,
	);
}

beforeAll(() => {
	vi.useFakeTimers();
	setGlobalSfxVolume(0);
});

afterAll(() => {
	vi.useRealTimers();
});

afterEach(() => {
	cleanup();
});

describe("CombatScene — fixed HUD", () => {
	it("shows the zone name and its static level", () => {
		renderScene();
		expect(screen.getByText("Whispering Woods")).toBeTruthy();
		expect(screen.getByText(m.level_short({ level: 2 }))).toBeTruthy();
	});

	it("shows XP as text and on the experience bar", () => {
		renderScene({ xp: 30, xpNeeded: 120 });
		expect(
			screen.getByText(m.status_xp_label({ current: 30, needed: 120 })),
		).toBeTruthy();
		const bar = screen.getByRole("progressbar", { name: m.xp_bar_aria() });
		expect(bar.getAttribute("aria-valuenow")).toBe("30");
		expect(bar.getAttribute("aria-valuemax")).toBe("120");
	});

	it("shows the player's HP on the health globe", () => {
		renderScene({ playerHp: 49.2, maxHp: 100 });
		expect(within(healthGlobeArea()).getByText("50/100")).toBeTruthy();
	});

	it("disables the loot button with no badge while the bag is empty", () => {
		const scene = renderScene({ bagCount: 0 });
		const loot = narrow(
			screen.getByRole("button", { name: m.loot_bag_aria_other({ count: 0 }) }),
			HTMLButtonElement,
		);
		expect(loot.disabled).toBe(true);
		expect(loot.textContent).toBe("");
		fireEvent.click(loot);
		expect(scene.props.onOpenBag).not.toHaveBeenCalled();
	});

	it("badges the loot button with the bag count and opens the bag", () => {
		const scene = renderScene({ bagCount: 4 });
		const loot = screen.getByRole("button", {
			name: m.loot_bag_aria_other({ count: 4 }),
		});
		expect(loot.textContent).toBe("4");
		fireEvent.click(loot);
		expect(scene.props.onOpenBag).toHaveBeenCalledTimes(1);
	});

	it("retreats from the Retreat button", () => {
		const scene = renderScene();
		const retreat = screen.getByRole("button", { name: m.retreat_to_map() });
		expect(retreat.textContent).toBe(m.retreat());
		fireEvent.click(retreat);
		expect(scene.props.onRetreat).toHaveBeenCalledTimes(1);
	});
});

describe("CombatScene — exploration and ambush", () => {
	it("draws the zone path with no enemy on screen", () => {
		renderScene({ state: "searching", enemies: [] });
		expect(zonePath()).toBeTruthy();
	});

	it("shows the ambush banner over the fight", async () => {
		const scene = renderScene({
			state: "engaged",
			ambushActive: true,
			enemies: [goblin()],
		});
		expect(screen.getByText(m.ambush_banner())).toBeTruthy();
		expect(zonePath()).toBeNull();

		scene.update({ state: "searching", ambushActive: false, enemies: [] });
		await advance(SETTLE_MS);
		expect(screen.queryByText(m.ambush_banner())).toBeNull();
		expect(zonePath()).toBeTruthy();
	});

	it("fades from the path into the fight, and back once it ends", async () => {
		const enemy = goblin();
		const scene = renderScene({ state: "searching" });
		scene.update({ state: "engaged", enemies: [enemy] });
		await advance(SETTLE_MS);
		expect(zonePath()).toBeNull();
		expect(
			screen.getByRole("img", { name: translateEnemyName(enemy) }),
		).toBeTruthy();

		scene.update({ state: "searching", enemies: [] });
		await advance(SETTLE_MS);
		expect(zonePath()).toBeTruthy();
	});

	it("shows the zone's scenery behind the fight only", async () => {
		const scene = renderScene({ state: "searching" });
		expect(screen.queryByTestId("fight-backdrop")).toBeNull();
		scene.update({ state: "engaged", enemies: [goblin()] });
		await advance(SETTLE_MS);
		expect(screen.getByTestId("fight-backdrop").getAttribute("src")).toBe(
			"/assets/sprites/cenarios/floresta-1.png",
		);
	});
});

describe("CombatScene — fight", () => {
	it("shows the sprite, the nameplate and the HP bar of an engaged enemy", async () => {
		const enemy = goblin();
		renderScene({ state: "engaged", enemies: [enemy] });
		await advance(SETTLE_MS);
		const name = translateEnemyName(enemy);
		expect(screen.getByRole("img", { name })).toBeTruthy();
		expect(screen.getByText(name)).toBeTruthy();
		expect(nameplate(enemy).style.opacity).toBe("1");
		expect(hpBar(enemy).style.opacity).toBe("1");
		expect(zonePath()).toBeNull();
	});

	it.each([
		["normal", "rgb(255, 255, 255)"],
		["magic", "rgb(136, 136, 255)"],
		["rare", "rgb(255, 255, 119)"],
	] as const)("tints a %s nameplate by rarity", (rarity, color) => {
		const enemy = goblin({ rarity });
		renderScene({ state: "engaged", enemies: [enemy] });
		expect(screen.getByText(translateEnemyName(enemy)).style.color).toBe(color);
	});

	it("uses the boss's own nameplate color and enlarges its sprite", () => {
		const enemy = gralfor();
		renderScene({ state: "engaged", enemies: [enemy] });
		const name = translateEnemyName(enemy);
		expect(name).toBe(m.boss_gralfor_name());
		expect(screen.getByText(name).style.color).toBe("rgb(255, 140, 58)");
		expect(spriteHoverTarget(enemy).firstElementChild?.classList).toContain(
			"scale-150",
		);
	});

	it("shows rounded-up enemy HP, and the barrier only when it has one", () => {
		const scene = renderScene({
			state: "engaged",
			enemies: [goblin({ currentHp: 11.2 })],
		});
		expect(screen.getByText("12 / 20")).toBeTruthy();
		expect(screen.queryByText(/^\+ /)).toBeNull();

		scene.update({
			enemies: [goblin({ currentBarrier: 3.4, scaled: { barrier: 8 } })],
		});
		expect(screen.getByText("+ 4 / 8")).toBeTruthy();
	});

	it("labels each kind of damage popup", () => {
		renderScene({
			state: "engaged",
			enemies: [goblin()],
			events: [
				ev({ isMiss: true, isCrit: true }),
				ev({ isBlocked: true }),
				ev({ amount: 40, isCrit: true }),
				ev({ amount: 5, isThorns: true }),
				ev({ amount: 9 }),
				ev({ amount: 6.4, isHealing: true, target: "player" }),
				ev({ amount: 0.3, isHealing: true, target: "player" }),
			],
		});
		expect(screen.getByText("MISS").classList).toContain("text-white/60");
		expect(screen.getByText("BLOCK").classList).toContain("text-blue-300");
		expect(screen.getByText("40!!!").classList).toContain("text-red-500");
		expect(screen.getByText("5").classList).toContain("text-purple-300");
		expect(screen.getByText("9").classList).toContain("text-white");
		expect(screen.getByText("+6").classList).toContain("text-green-400");
		expect(screen.queryByText("+0")).toBeNull();
	});

	it("floats enemy hits over the sprite and player hits over the globe", () => {
		renderScene({
			state: "engaged",
			enemies: [goblin()],
			events: [ev({ amount: 31 }), ev({ amount: 17, target: "player" })],
		});
		const globe = healthGlobeArea();
		expect(within(globe).queryByText("31")).toBeNull();
		const playerHit = within(globe).getByText("17");
		expect(playerHit.classList).toContain("text-red-400");
		expect(screen.getByText("31").classList).toContain("text-white");
	});

	it("opens the monster tooltip on hover for a magic enemy", () => {
		const enemy = goblin({ rarity: "magic", mods: ["monsterIncreasedLife"] });
		renderScene({ state: "engaged", enemies: [enemy] });
		const hoverTarget = spriteHoverTarget(enemy);
		const modLine = translateMonsterModDescription(
			"monsterIncreasedLife",
			enemy.scaled,
		);

		fireEvent.mouseEnter(hoverTarget);
		expect(screen.getByText(modLine)).toBeTruthy();
		fireEvent.mouseLeave(hoverTarget);
		expect(screen.queryByText(modLine)).toBeNull();
	});

	it("shows the boss's stat sheet on hover", () => {
		const enemy = gralfor();
		renderScene({ state: "engaged", enemies: [enemy] });
		fireEvent.mouseEnter(spriteHoverTarget(enemy));
		expect(screen.getByText(m.stat_resistances())).toBeTruthy();
	});

	it("has no tooltip for a normal enemy", () => {
		const enemy = goblin();
		renderScene({ state: "engaged", enemies: [enemy] });
		fireEvent.mouseEnter(spriteHoverTarget(enemy));
		expect(screen.getAllByText(m.level_short({ level: 3 }))).toHaveLength(1);
	});
});

describe("CombatScene — groups", () => {
	const pair = () => [
		goblin({ slot: 0 }),
		goblin({ slot: 1, def: MONSTERS.morcego, level: 4 }),
	];
	const targetButton = (enemy: Enemy) =>
		screen.queryByRole("button", {
			name: m.target_enemy_aria({ name: translateEnemyName(enemy) }),
		});

	it("draws every enemy with its own name and HP bar", async () => {
		const group = pair();
		renderScene({ state: "engaged", enemies: group, targetSlot: 0 });
		await advance(SETTLE_MS);
		for (const enemy of group) {
			expect(
				screen.getByRole("img", { name: translateEnemyName(enemy) }),
			).toBeTruthy();
			expect(nameplate(enemy).style.opacity).toBe("1");
		}
		expect(screen.getAllByText("12 / 20")).toHaveLength(2);
	});

	it("marks the target and selects another by click", () => {
		const group = pair();
		const scene = renderScene({
			state: "engaged",
			enemies: group,
			targetSlot: 0,
		});
		expect(screen.getAllByTestId("target-marker")).toHaveLength(1);
		expect(targetButton(group[0])?.getAttribute("aria-pressed")).toBe("true");
		const other = narrow(targetButton(group[1]), HTMLButtonElement);
		fireEvent.click(other);
		expect(scene.props.onSelectTarget).toHaveBeenCalledExactlyOnceWith(1);
	});

	it("has nothing to select against a lone enemy or before the fight", () => {
		const scene = renderScene({
			state: "engaged",
			enemies: [goblin()],
			targetSlot: 0,
		});
		expect(targetButton(goblin())).toBeNull();
		expect(screen.queryByTestId("target-marker")).toBeNull();
		scene.update({
			state: "rare_intro",
			rareIntroStage: "hp",
			enemies: pair(),
		});
		expect(targetButton(pair()[1])).toBeNull();
	});

	it("keeps the dead in place, unnamed and unselectable", async () => {
		const [first, second] = pair();
		const dead = { ...first, currentHp: 0 };
		renderScene({ state: "engaged", enemies: [dead, second], targetSlot: 1 });
		await advance(SETTLE_MS);
		expect(
			screen.getByRole("img", { name: translateEnemyName(dead) }),
		).toBeTruthy();
		expect(nameplate(dead).style.opacity).toBe("0");
		expect(targetButton(dead)).toBeNull();
		expect(targetButton(second)).toBeTruthy();
	});

	it("floats a hit only over the enemy that took it", () => {
		const group = pair();
		renderScene({
			state: "engaged",
			enemies: group,
			events: [ev({ amount: 31, enemySlot: 1 })],
		});
		const hit = screen.getByText("31");
		const figureOf = (enemy: Enemy) =>
			narrow(spriteHoverTarget(enemy).parentElement, HTMLElement);
		expect(figureOf(group[1]).contains(hit)).toBe(true);
		expect(figureOf(group[0]).contains(hit)).toBe(false);
	});
});

async function introCascade({
	enemy,
	...props
}: Partial<Props> & { enemy: Enemy }) {
	renderScene({ ...props, enemies: [enemy] });
	await advance(SETTLE_MS);
	return {
		sprite: spriteHoverTarget(enemy).isConnected,
		name: nameplate(enemy).style.opacity,
		hp: hpBar(enemy).style.opacity,
	};
}

describe("CombatScene — rare intro", () => {
	it.each([
		["sprite", "0", "0"],
		["name", "1", "0"],
		["hp", "1", "1"],
	] as const)(
		"at the %s stage shows the nameplate at %s and the HP bar at %s",
		async (stage, name, hp) => {
			const cascade = await introCascade({
				state: "rare_intro",
				rareIntroStage: stage,
				enemy: goblin({ rarity: "rare" }),
			});
			expect(cascade).toEqual({ sprite: true, name, hp });
		},
	);
});

describe("CombatScene — boss intro", () => {
	it.each([
		["sprite", "0", "0"],
		["impact", "0", "0"],
		["name", "1", "0"],
		["hp", "1", "1"],
	] as const)(
		"at the %s stage shows the nameplate at %s and the HP bar at %s",
		async (stage, name, hp) => {
			const cascade = await introCascade({
				state: "boss_intro",
				bossIntroStage: stage,
				isBossNode: true,
				enemy: gralfor(),
			});
			expect(cascade).toEqual({ sprite: true, name, hp });
		},
	);

	it("shakes the scene at the impact beat until the animation ends", () => {
		const scene = renderScene({
			state: "boss_intro",
			bossIntroStage: "sprite",
			isBossNode: true,
			enemies: [gralfor()],
		});
		expect(scene.section().classList.contains("boss-screenshake")).toBe(false);

		scene.update({ bossIntroStage: "impact" });
		expect(scene.section().classList.contains("boss-screenshake")).toBe(true);

		fireEvent.animationEnd(scene.section());
		expect(scene.section().classList.contains("boss-screenshake")).toBe(false);
	});

	it("doesn't shake for a rare at the same beat name", () => {
		const scene = renderScene({
			state: "boss_intro",
			bossIntroStage: "impact",
			enemies: [goblin({ rarity: "rare" })],
		});
		expect(scene.section().classList.contains("boss-screenshake")).toBe(false);
	});
});

describe("CombatScene — victory", () => {
	it("floats the kill's XP and fades the nameplate and HP bar", async () => {
		const enemy = goblin();
		const scene = renderScene({ state: "engaged", enemies: [enemy] });
		await advance(SETTLE_MS);

		scene.update({ state: "victory", lastKillXp: 7 });
		expect(screen.getByText("+7 XP")).toBeTruthy();
		await advance(SETTLE_MS);
		expect(
			screen.getByRole("img", { name: translateEnemyName(enemy) }),
		).toBeTruthy();
		expect(nameplate(enemy).style.opacity).toBe("0");
		expect(hpBar(enemy).style.opacity).toBe("0");

		scene.update({ state: "searching", enemies: [] });
		await advance(SETTLE_MS);
		expect(screen.queryByText("+7 XP")).toBeNull();
	});

	it("has no XP popup without a recorded kill", () => {
		renderScene({
			state: "victory",
			enemies: [goblin()],
			lastKillXp: undefined,
		});
		expect(screen.queryByText(/XP$/)).toBeNull();
	});
});

describe("CombatScene — zone complete", () => {
	it("replaces the enemy with the zone-complete panel after the miniboss", () => {
		const enemy = goblin({ rarity: "rare" });
		const scene = renderScene({ state: "miniboss_victory", enemies: [enemy] });
		expect(screen.getByText(m.zone_complete_title())).toBeTruthy();
		expect(screen.getByText(m.miniboss_modal_body())).toBeTruthy();
		expect(
			screen.queryByRole("img", { name: translateEnemyName(enemy) }),
		).toBeNull();
		expect(screen.queryByText("12 / 20")).toBeNull();

		fireEvent.click(
			screen.getByRole("button", { name: m.miniboss_modal_continue() }),
		);
		expect(scene.props.onDismissMinibossModal).toHaveBeenCalledTimes(1);
		fireEvent.click(
			screen.getByRole("button", { name: m.miniboss_modal_retreat() }),
		);
		expect(scene.props.onRetreat).toHaveBeenCalledTimes(1);
	});

	it("offers only the retreat on a boss node", () => {
		renderScene({
			state: "miniboss_victory",
			isBossNode: true,
			enemies: [gralfor()],
		});
		expect(
			screen.queryByRole("button", { name: m.miniboss_modal_continue() }),
		).toBeNull();
		expect(
			screen.getByRole("button", { name: m.miniboss_modal_retreat() }),
		).toBeTruthy();
	});
});

describe("CombatScene — Safe Zone", () => {
	const choice = (name: string) =>
		narrow(screen.getByRole("button", { name }), HTMLButtonElement);

	it("fades into the Safe Zone with the zone's line", async () => {
		const scene = renderScene({ state: "searching" });
		scene.update({ state: "acampamento" });
		expect(screen.getByText(m.safe_zone_title())).toBeTruthy();
		await advance(SETTLE_MS);
		expect(zonePath()).toBeNull();
		expect(screen.getByText(translateCampLine(ZONE_ID))).toBeTruthy();
	});

	it("offers camping, the stone and walking on", () => {
		const { props } = renderScene({ state: "acampamento" });
		fireEvent.click(choice(m.safe_zone_camp({ count: 2 })));
		fireEvent.click(choice(m.safe_zone_stone({ count: 1 })));
		fireEvent.click(choice(m.camp_press_onward()));
		expect(props.safeZone.onCamp).toHaveBeenCalledTimes(1);
		expect(props.safeZone.onUseStone).toHaveBeenCalledTimes(1);
		expect(props.safeZone.onContinue).toHaveBeenCalledTimes(1);
		expect(screen.getByText(m.safe_zone_stone_hint())).toBeTruthy();
	});

	it("disables what the player doesn't carry", () => {
		const { safeZone } = baseProps();
		renderScene({
			state: "acampamento",
			safeZone: {
				...safeZone,
				campKits: 0,
				canCamp: false,
				teleportStones: 0,
				canUseStone: false,
			},
		});
		expect(choice(m.safe_zone_camp({ count: 0 })).disabled).toBe(true);
		expect(choice(m.safe_zone_stone({ count: 0 })).disabled).toBe(true);
		expect(choice(m.camp_press_onward()).disabled).toBe(false);
	});

	it("warns that the stone saves only 30% in the lair", () => {
		renderScene({ state: "acampamento", isBossNode: true });
		expect(screen.getByText(m.safe_zone_stone_hint_lair())).toBeTruthy();
	});
});

describe("CombatScene — consumables", () => {
	const CONSUMABLES = [
		{
			key: "potion",
			name: m.potion_use_aria(),
			count: "potions",
			can: "canUsePotion",
			use: "onUsePotion",
		},
		{
			key: "teleport",
			name: m.teleport_use_aria(),
			count: "teleportStones",
			can: "canUseTeleportStone",
			use: "onUseTeleportStone",
		},
	] as const;

	it.each(CONSUMABLES)("$key shows its count and fires on click", (c) => {
		const scene = renderScene({ [c.count]: 5 });
		const button = screen.getByRole("button", { name: c.name });
		expect(button.textContent).toBe("5");
		fireEvent.click(button);
		expect(scene.props[c.use]).toHaveBeenCalledTimes(1);
	});

	it.each(CONSUMABLES)("$key is disabled when it can't be used", (c) => {
		const scene = renderScene({ [c.can]: false });
		const button = narrow(
			screen.getByRole("button", { name: c.name }),
			HTMLButtonElement,
		);
		expect(button.disabled).toBe(true);
		fireEvent.click(button);
		expect(scene.props[c.use]).not.toHaveBeenCalled();
	});

	it.each(CONSUMABLES)("$key reports hover and focus to the text log", (c) => {
		const scene = renderScene();
		const button = screen.getByRole("button", { name: c.name });
		const hover = scene.props.onConsumableHover;
		fireEvent.mouseEnter(button);
		expect(hover).toHaveBeenLastCalledWith(c.key);
		fireEvent.mouseLeave(button);
		expect(hover).toHaveBeenLastCalledWith(null);
		fireEvent.focus(button);
		expect(hover).toHaveBeenLastCalledWith(c.key);
		fireEvent.blur(button);
		expect(hover).toHaveBeenLastCalledWith(null);
	});
});

describe("CombatScene — skills and mana", () => {
	const skill = (overrides: Partial<SkillView> = {}): SkillView => ({
		id: "cleave",
		manaCost: 20,
		cooldownMs: 8000,
		cooldownLeftMs: 0,
		affordable: true,
		auto: false,
		damageLine: "10-20",
		sharedLine: null,
		...overrides,
	});
	const castButton = () =>
		narrow(
			screen.getByRole("button", { name: m.skill_cleave_name() }),
			HTMLButtonElement,
		);

	it("shows the mana on its globe", () => {
		renderScene({ mana: 42, maxMana: 60 });
		const globe = screen.getByRole("img", { name: m.mana_globe_aria() });
		expect(within(globe).getByText("42/60")).toBeTruthy();
	});

	it("casts by click and by its number key", () => {
		const scene = renderScene({ skills: [skill()] });
		fireEvent.click(castButton());
		fireEvent.keyDown(window, { key: "1" });
		fireEvent.keyDown(window, { key: "2" });
		expect(scene.props.onCastSkill).toHaveBeenCalledTimes(2);
		expect(scene.props.onCastSkill).toHaveBeenCalledWith("cleave");
	});

	it("ignores the number keys inside a modal", () => {
		const scene = renderScene({ skills: [skill()] });
		const { getByTestId } = render(<div role="dialog" data-testid="modal" />);
		fireEvent.keyDown(getByTestId("modal"), { key: "1" });
		expect(scene.props.onCastSkill).not.toHaveBeenCalled();
	});

	it("is disabled on cooldown, with the seconds left, and without mana", () => {
		const scene = renderScene({ skills: [skill({ cooldownLeftMs: 2300 })] });
		expect(castButton().disabled).toBe(true);
		expect(within(castButton()).getByText("3")).toBeTruthy();
		scene.update({ skills: [skill({ affordable: false })] });
		expect(castButton().disabled).toBe(true);
	});

	it("toggles the auto check", () => {
		const scene = renderScene({ skills: [skill({ auto: true })] });
		const check = screen.getByRole("button", {
			name: m.skill_auto_aria({ name: m.skill_cleave_name() }),
		});
		expect(check.getAttribute("aria-pressed")).toBe("true");
		fireEvent.click(check);
		expect(scene.props.onToggleAutoCast).toHaveBeenCalledExactlyOnceWith(
			"cleave",
		);
	});

	it("shows the caster's basic spell, and nothing in its place otherwise", () => {
		const scene = renderScene({ basicSpell: "7-13" });
		const dart = () =>
			screen.queryByRole("img", { name: m.skill_basic_name() });
		expect(dart()).toBeTruthy();
		scene.update({ basicSpell: null });
		expect(dart()).toBeNull();
	});

	it("plays the skill's effect over the enemy it hit and marks a staggered one", () => {
		renderScene({
			state: "engaged",
			enemies: [goblin({ staggered: true })],
			events: [ev({ skillId: "blizzard" })],
		});
		expect(screen.getByTestId("skill-fx-blizzard")).toBeTruthy();
		expect(screen.getByText(m.enemy_staggered())).toBeTruthy();
	});
});
