import { Button } from "#/components/ui/button";
import { translateCampLine } from "#/game/world/i18n";
import { m } from "#/paraglide/messages";

import CampFire from "./CampFire";

export interface SafeZoneActions {
	campKits: number;
	canCamp: boolean;
	onCamp: () => void;
	teleportStones: number;
	canUseStone: boolean;
	onUseStone: () => void;
	onContinue: () => void;
}

export default function CampScreen({
	zoneId,
	keepsAllWithStone,
	safeZone,
}: {
	zoneId: string;
	keepsAllWithStone: boolean;
	safeZone: SafeZoneActions;
}) {
	return (
		<div className="absolute inset-0">
			<CampFire />
			<div className="pointer-events-none relative z-10 flex h-full flex-col items-center justify-between px-6 pt-16 pb-6 text-center">
				<div className="flex flex-col items-center gap-3">
					<div
						className="display-title text-3xl uppercase tracking-[0.2em]"
						style={{
							color: "#ffd966",
							textShadow: "0 0 16px rgba(255, 217, 102, 0.45)",
						}}
					>
						{m.safe_zone_title()}
					</div>
					<p className="max-w-xs text-sm text-white/70">
						{translateCampLine(zoneId)}
					</p>
				</div>
				<div className="pointer-events-auto flex items-stretch gap-3">
					<Choice
						label={m.safe_zone_camp({ count: safeZone.campKits })}
						hint={m.safe_zone_camp_hint()}
						disabled={!safeZone.canCamp}
						onChoose={safeZone.onCamp}
					/>
					<Choice
						label={m.safe_zone_stone({ count: safeZone.teleportStones })}
						hint={
							keepsAllWithStone
								? m.safe_zone_stone_hint()
								: m.safe_zone_stone_hint_lair()
						}
						disabled={!safeZone.canUseStone}
						onChoose={safeZone.onUseStone}
					/>
					<Choice
						label={m.camp_press_onward()}
						hint={m.safe_zone_onward_hint()}
						disabled={false}
						onChoose={safeZone.onContinue}
					/>
				</div>
			</div>
		</div>
	);
}

function Choice({
	label,
	hint,
	disabled,
	onChoose,
}: {
	label: string;
	hint: string;
	disabled: boolean;
	onChoose: () => void;
}) {
	return (
		<div className="flex w-60 flex-col gap-1.5">
			<Button
				variant="hud"
				size="hud-lg"
				caps
				onClick={onChoose}
				disabled={disabled}
			>
				{label}
			</Button>
			<span className="text-sm text-white/60">{hint}</span>
		</div>
	);
}
