import { Check, Sparkle } from "lucide-react";
import { useEffect, useEffectEvent } from "react";

import { Button } from "#/components/ui/button";
import Tooltip from "#/components/ui/tooltip";
import type { SkillId } from "#/game/skills/data";
import { m } from "#/paraglide/messages";

import { hotkeySkill, SKILL_TEXT, type SkillView } from "./skill-view";

export default function SkillBar({
	skills,
	basicSpell,
	onCast,
	onToggleAuto,
}: {
	skills: readonly SkillView[];
	basicSpell: string | null;
	onCast: (id: SkillId) => void;
	onToggleAuto: (id: SkillId) => void;
}) {
	const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
		const typing =
			event.target instanceof HTMLElement &&
			event.target.closest("input, textarea, select, [role=dialog]");
		if (typing || event.repeat) return;
		const id = hotkeySkill(event.key, skills);
		if (id) onCast(id);
	});
	useEffect(() => {
		const listener = (event: KeyboardEvent) => onKeyDown(event);
		window.addEventListener("keydown", listener);
		return () => window.removeEventListener("keydown", listener);
	}, []);

	return (
		<div className="flex items-start gap-4">
			{basicSpell && <BasicSpell damageLine={basicSpell} />}
			{skills.map((skill, index) => (
				<SkillSlot
					key={skill.id}
					skill={skill}
					hotkey={index + 1}
					onCast={() => onCast(skill.id)}
					onToggleAuto={() => onToggleAuto(skill.id)}
				/>
			))}
		</div>
	);
}

function BasicSpell({ damageLine }: { damageLine: string }) {
	return (
		<Tooltip
			content={
				<SkillTooltip
					name={m.skill_basic_name()}
					lines={[damageLine, m.skill_basic_desc()]}
				/>
			}
		>
			<div
				role="img"
				aria-label={m.skill_basic_name()}
				className="flex size-20 items-center justify-center rounded-full border border-white/40 bg-black"
			>
				<Sparkle className="size-9 text-violet-300" />
			</div>
		</Tooltip>
	);
}

function SkillSlot({
	skill,
	hotkey,
	onCast,
	onToggleAuto,
}: {
	skill: SkillView;
	hotkey: number;
	onCast: () => void;
	onToggleAuto: () => void;
}) {
	const { Icon, color, ...text } = SKILL_TEXT[skill.id];
	const name = text.name();
	const onCooldown = skill.cooldownLeftMs > 0;
	const cost = m.skill_cost({
		cost: skill.manaCost,
		seconds: skill.cooldownMs / 1000,
	});
	return (
		<div className="flex flex-col items-center gap-1.5">
			<Tooltip
				content={
					<SkillTooltip
						name={name}
						lines={[
							text.description(),
							skill.damageLine,
							...(skill.sharedLine ? [skill.sharedLine] : []),
							cost,
						]}
					/>
				}
			>
				<Button
					variant="hud"
					size="hud-slot"
					onClick={onCast}
					disabled={onCooldown || !skill.affordable}
					aria-label={name}
					className="overflow-hidden"
				>
					<Icon className="size-10" style={{ color }} />
					{onCooldown && (
						<span
							aria-hidden
							className="absolute inset-x-0 bottom-0 bg-black/75 transition-[height] duration-1000 ease-linear"
							style={{
								height: `${(skill.cooldownLeftMs / skill.cooldownMs) * 100}%`,
							}}
						/>
					)}
					{onCooldown && (
						<span className="absolute inset-0 flex items-center justify-center font-bold text-2xl text-white">
							{Math.ceil(skill.cooldownLeftMs / 1000)}
						</span>
					)}
					<span className="absolute top-0.5 left-1.5 text-sm text-white/70">
						{hotkey}
					</span>
					<span className="absolute right-1.5 bottom-0.5 text-sm text-blue-300">
						{skill.manaCost}
					</span>
				</Button>
			</Tooltip>
			<Button
				variant="toggle"
				size="tab-sm"
				onClick={onToggleAuto}
				aria-pressed={skill.auto}
				aria-label={m.skill_auto_aria({ name })}
			>
				<Check className={skill.auto ? "size-3" : "size-3 opacity-20"} />
				{m.skill_auto()}
			</Button>
		</div>
	);
}

function SkillTooltip({
	name,
	lines,
}: {
	name: string;
	lines: readonly string[];
}) {
	return (
		<div className="space-y-1">
			<div className="text-sm text-yellow-300">{name}</div>
			{lines.map((line) => (
				<div key={line}>{line}</div>
			))}
		</div>
	);
}
