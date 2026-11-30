import { m } from "#/paraglide/messages";

import { fillPercent } from "../fill-percent";

export default function ManaGlobe({
	mana,
	max,
}: {
	mana: number;
	max: number;
}) {
	return (
		<div
			role="img"
			aria-label={m.mana_globe_aria()}
			className="relative flex size-36 items-center justify-center overflow-hidden rounded-full border-2 border-white/40 bg-black"
		>
			<div
				aria-hidden
				className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-blue-900 to-blue-500 transition-[height] duration-100"
				style={{ height: `${fillPercent(mana, max)}%` }}
			/>
			<span className="relative z-10 font-bold text-base text-white leading-tight">
				{mana}/{max}
			</span>
		</div>
	);
}
