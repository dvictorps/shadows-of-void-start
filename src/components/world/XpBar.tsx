import { m } from "#/paraglide/messages";

import { fillPercent } from "./fill-percent";

export function XpBar({ xp, xpNeeded }: { xp: number; xpNeeded: number }) {
	return (
		<div className="flex-1 space-y-1">
			<div className="text-sm uppercase tracking-wider text-yellow-300/80">
				{m.status_xp_label({ current: xp, needed: xpNeeded })}
			</div>
			<div
				role="progressbar"
				aria-label={m.xp_bar_aria()}
				aria-valuenow={xp}
				aria-valuemin={0}
				aria-valuemax={xpNeeded}
				className="h-2 w-full overflow-hidden rounded-full bg-white/10"
			>
				<div
					className="h-full bg-yellow-300 transition-[width] duration-200"
					style={{ width: `${fillPercent(xp, xpNeeded)}%` }}
				/>
			</div>
		</div>
	);
}
