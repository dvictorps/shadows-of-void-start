import { m } from "#/paraglide/messages";

import { fillPercent } from "../fill-percent";

export default function XpStrip({
	xp,
	xpNeeded,
}: {
	xp: number;
	xpNeeded: number;
}) {
	return (
		<div className="group absolute inset-x-0 bottom-0 z-10 pt-3">
			<span className="-translate-x-1/2 pointer-events-none absolute bottom-full left-1/2 bg-black/85 px-2 py-0.5 text-sm text-yellow-300 uppercase tracking-wider opacity-0 transition-opacity group-hover:opacity-100">
				{m.status_xp_label({ current: xp, needed: xpNeeded })}
			</span>
			<div
				role="progressbar"
				aria-label={m.xp_bar_aria()}
				aria-valuenow={xp}
				aria-valuemin={0}
				aria-valuemax={xpNeeded}
				className="h-1.5 w-full bg-white/10"
			>
				<div
					className="h-full bg-yellow-300 transition-[width] duration-200"
					style={{ width: `${fillPercent(xp, xpNeeded)}%` }}
				/>
			</div>
		</div>
	);
}
