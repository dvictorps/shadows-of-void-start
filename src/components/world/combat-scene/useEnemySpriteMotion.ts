import { useAnimationControls } from "framer-motion";
import { useEffect, useMemo } from "react";

import type { DamageEvent } from "#/hooks/useCombatLoop";

export function useEnemySpriteMotion(enemyEvents: DamageEvent[]) {
	const lastDamagingHit = useMemo(
		() => enemyEvents.findLast((e) => !e.isMiss && !e.isBlocked) ?? null,
		[enemyEvents],
	);
	const enemyControls = useAnimationControls();
	const redFlashControls = useAnimationControls();

	useEffect(() => {
		if (!lastDamagingHit) return;
		const amp = lastDamagingHit.isCrit ? 6 : 4;
		void enemyControls.start({
			x: [0, -amp, amp, -Math.round(amp * 0.7), Math.round(amp * 0.5), 0],
			transition: { duration: 0.2, times: [0, 0.2, 0.4, 0.6, 0.8, 1] },
		});
		void redFlashControls.start({
			opacity: [0, 1, 0],
			transition: { duration: 0.22, times: [0, 0.18, 1], ease: "easeOut" },
		});
	}, [lastDamagingHit, enemyControls, redFlashControls]);

	return { enemyControls, redFlashControls };
}
