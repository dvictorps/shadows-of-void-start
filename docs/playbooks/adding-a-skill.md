# Adding a skill

Skills come from the equipped weapon ([ADR 0011](../adr/0011-weapon-skills-and-spell-damage.md)); the rules are in CONTEXT.md → Skills and mana. Sentinel: [`_examples/skill-example.ts`](./_examples/skill-example.ts).

## Steps

1. **`src/game/skills/data.ts`**: add the id to `SKILL_IDS`, its definition to `SKILLS`, and the id to the weapons that give it in `WEAPON_SKILLS`.
2. **Pattern**: `single`, `area` (full on a lone enemy, 2/3 each when shared), `spread` (N hits around the living) or `carry` (overkill moves on). A new pattern is a case in `castPattern` (`src/game/skills/cast.ts`) with a test.
3. **Power**: `attack` is a share of the weapon from level 1 to the cap; `spell` has an element, a multiple of the spell base and an effectiveness for gear flat damage.
4. **Text**: `skill_<id>_name` and `skill_<id>_desc` in `messages/en.json` and `pt.json`, then the entry in `SKILL_TEXT` (`src/components/world/combat-scene/skill-view.ts`) with an icon and a color.
5. **Effect**: an entry in `FX` (`combat-scene/SkillFx.tsx`).
6. A new rider (like `pushback` or `refundOnKill`) is a field on `SkillDefinition`, carried by `buildSkillProfiles`, applied in `useCombatTick` **and** in `src/game/simulation/zone-run.ts`.
7. Document it in CONTEXT.md and look at the balance table: `BALANCE_REPORT=1 npx vitest run src/game/simulation`.

## Validation

```bash
npx tsc --noEmit
npx vitest run src/game/skills src/game/simulation src/hooks src/components/world
pnpm lint:errors
```
