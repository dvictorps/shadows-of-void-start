import { useCallback, useState } from "react";
import { z } from "zod";

import { SKILL_IDS, type SkillId } from "#/game/skills/data";

const STORAGE_KEY = "combat.autoCast";
const storedSchema = z.array(z.enum(SKILL_IDS));

function readStored(): ReadonlySet<SkillId> {
	if (globalThis.window === undefined) return new Set();
	const raw = window.localStorage.getItem(STORAGE_KEY);
	if (raw === null) return new Set();
	try {
		return new Set(storedSchema.parse(JSON.parse(raw)));
	} catch {
		return new Set();
	}
}

export function useAutoCast() {
	const [autoCast, setAutoCast] = useState(readStored);

	const toggleAutoCast = useCallback(
		(id: SkillId) => {
			const next = new Set(autoCast);
			if (!next.delete(id)) next.add(id);
			window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...next]));
			setAutoCast(next);
		},
		[autoCast],
	);

	return { autoCast, toggleAutoCast };
}
