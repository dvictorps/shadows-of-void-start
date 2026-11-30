# Future: group combat, active skills, class identity

**Status**: designed with the owner on 2026-11-30; being built in the order below. `CONTEXT.md` keeps describing the game as it is; a rule moves there in the PR that ships it.

## Delivery order

(1) combat engine, targeting and kill pacing for N enemies, content still one at a time; (2) screen and HUD; (3) mana and weapon skills; (4) spell model, Attunement removed; (5) groups on in the zones, monster resistances, weapon identity numbers, balance simulation; (6) Safe Zones and Acampamento. Each step is its own PR to `dev`, playable by itself.

## Decided

- **Auto-battle stays.** A fight can hold several enemies at once, all on screen.
- **Group** = the enemies of one encounter. A normal encounter is a group of 1 or 2; an **ambush** is always a group of 2 or more (today it is a queue of 1v1 fights).
- **Full-strength enemies, small groups.** Each enemy keeps its own attack bar and its full stats, and all of them attack at the same time. There is no hidden reduction for being in a group; group size is the balance lever. Exact sizes and enemy damage get their own balance pass.
- **The basic attack always hits one enemy**, for every class: automatic and free. No stance and no basic-attack selector. The Mage's is the basic spell.
- **Every class has active skills** that cost **mana** and have a cooldown. Area damage comes from them. Attack skills take their base damage from the weapon.
- **Skills come from the equipped weapon** (working decision; the owner may revisit it): whoever holds the weapon has its skill, and swapping weapons swaps the skill.
- **Skill level follows the character level**, for now. The passive tree is not part of this work; another way of leveling skills may replace this later.
- **Weapon skills** (first draft, one per weapon type):
  - Mace, _Abalo_: low damage to every enemy and pushes their attack bars back.
  - Axe, _Ceifada_: a heavy hit on the target; the damage left over after a kill carries to the next enemy.
  - Sword, _Dança de Lâminas_: five cuts spread over the living enemies (all five on one if it is alone).
  - Dagger, _Execução_: single target, guaranteed crit; a kill refunds the mana and resets the cooldown.
  - Bow, _Chuva de Flechas_: hits every enemy.
  - Wand and staff: the basic attack is _Dardo Arcano_ (single target, free). Without a skill the damage is **arcane, which has no element**: no elemental resistance reduces it. In the code it is physical; text shown to the player says arcane ([ADR 0011](../adr/0011-weapon-skills-and-spell-damage.md)), plus three area spells, one per element, each with its own cooldown: _Chuva de Fogo_, _Nevasca_, _Relâmpago_. Every caster weapon gives all three.
- **Targeting**: the basic attack goes to the first living enemy in the line, left to right, until it dies. Clicking an enemy makes it the target, free and instant; when the target dies, it goes back to the first one alive. Skills use the same target (_Ceifada_ starts on it). Changing target keeps the player's attack bar. No front / back rows for now.
- **Group sizes and rarity** (starting numbers, to be checked by a simulation of the three classes before they ship). A regular encounter keeps 10% magic per monster:

  | Zone                | Regular encounter is a pair | Ambush size | Ambush magic chance, per monster |
  | ------------------- | --------------------------- | ----------- | -------------------------------- |
  | Starter Forest      | 20%                         | 2           | 25%                              |
  | Deep Forest         | 30%                         | 2–3         | 25%                              |
  | Putrid Swamp        | 35%                         | 2–3         | 30%                              |
  | Crypt of the Fallen | 40%                         | 2–3         | 30%                              |
  | Dark Castle         | 45%                         | 3           | 35%                              |
  | Void Rift           | 50%                         | 3–4         | 35%                              |

- **Full XP and drops per enemy**, credited as each one dies. Spawn gaps grow with the pair chance (×1.2 in the first zone, ×1.5 in the last) so a visit yields about the kills it yields today: fewer fights, each one heavier.
- **The Zone Path shows one dot per enemy**, so pairs and ambushes are seen coming; rarity stays hidden.
- **Area skills are calibrated on a lone enemy and lose damage when shared.** The skill's number is what one enemy alone takes; against two or more, each takes a fixed share of it (start at 2/3), never `1/N`. Same damage as a +50% lone-target bonus, stated the other way.
- **Minibosses may bring one normal monster along, by chance**: never in the Starter Forest, 25% in the Deep Forest, 50% from the Putrid Swamp on (starting numbers). "Zone Complete" shows once the whole group is dead. The gauntlet rares and Gralfor fight alone.
- **Camps and Incenso Etéreo as they are today go away**, incense counters included (nothing is converted). The route has **Zonas Seguras** (Safe Zones): a place, not a rest by itself. There the player may camp by spending an **Acampamento** (the item; the place is never called that), bought only in the city and priced **above the Teleport Stone** (40 rubys; 60 to start). Reaching a Safe Zone gives no free way out with the loot; a Teleport Stone can be used there.
- **At a Safe Zone**: the Teleport Stone keeps 100% of the bag and ends the run (30% anywhere else); walking out keeps 30%; spending an Acampamento restores life, mana and barrier to full and the route goes on, without protecting the loot. Gralfor's lair gets one Safe Zone after the third rare, where camping is allowed but the stone still keeps 30%.
- **Combat screen**: enemies side by side facing the player (up to 4 at today's sprite size), no player sprite. Each has its name above and its life bar below; no action bars on screen. An arrow marks the target; damage numbers appear over whoever was hit. A dead enemy leaves its place empty, the others don't move. When a rare brings a companion, both wait for the rare's intro.
- **HUD** (owner's sketch): life globe bottom left, mana globe bottom right, the skill bar between them, consumables in a column above the mana globe, XP as a thin strip against the bottom edge of the view. The element selector and the incense button go away. Skills on keys 1–3.
- **Auto-recast** only fires in a fight, waits when mana is short, and is saved in the browser. A two-handed weapon shares the one-handed skill; dual-wielding uses the main hand's skill. A non-mage holding a wand casts with it.
- **Melee damage and Strength stop applying to the bow** (today `rollPlayerSwing` adds `inc.melee` to every attack).
- **Kill pacing counts the whole group** (the ceiling assumes one monster per regular encounter today).
- **No data migration or compatibility for existing characters and items**: the game is not in production (owner, 2026-11-30).
- **Skills are cast by hand, with an auto-recast check per skill**: checked, the skill is reused every time its cooldown ends. (Replaces the earlier idea of automatic casting as a later unlock.)
- **Mana is a resource to manage**: spend now or save it for the ambush seen ahead on the Zone Path. The Mage has the largest natural pool, the Warrior the smallest, the Rogue in between. Starting numbers, to tune: base pool 60 / 80 / 120 (Warrior / Rogue / Mage), regen 2.5% of the pool per second including while walking, a skill costs ~20–25 with an ~8 s cooldown.
- **Area spells of different elements** differ by animation and by the monsters' resistances.
- **Attacks scale with the weapon, spells scale with the spell.** Each spell has a fixed element, a base damage that grows with its level, and an effectiveness: `damage = (spell base + gear flat × effectiveness) × (1 + Σincreased)`. Wand and staff lose their base damage and become amplifiers (flat to spells, % spell damage, cast speed, crit, + spell levels).
- **Elemental Attunement is removed**: the conversion, the level bonus, the element selector and its cooldown. No bonus replaces it.
- **The Mage always has a basic spell**: permanent and free to cast, shown on the combat HUD, so running out of resource never stops the Mage.
- **Weapon archetypes get distinct traits.** Crit affinity: dagger highest, sword in between, axe below the sword. Speed and damage: the axe is slower and hits harder than the sword, the mace much slower and much harder. These differ by numbers alone.

## Open

- How `Abalo` reads with no action bar on screen (proposed: a knockback and a short "stunned" mark on the enemy).
- The growth curve of spell bases (~3.3% per level to start) and of attack-skill multipliers (Ceifada 180% → 230% over 100 levels).
- Monster resistances: normal monsters declare none today.
- How the spell model reads on tooltips and item comparison (proposed: the spell shows its final damage with the gear; comparing items shows the change).
- Mana: growth of pool and cost with level, INT → mana, gear mod values (regen rolls up to 10/s per piece, which erases the resource). Proposed: full on zone entry, client only.
- Acampamento carry cap (proposed 3).
- Class mechanics of Warrior and Rogue, and what the Mage has besides the pool.
- **For step 5**: the server's `recordKill` sets `inCamp` on a miniboss kill and clears it on a regular one, so a companion killed after its miniboss would cost the player the 100% bag tier at the Zone Complete panel, and one still alive would be fought with that tier already on. Credit the miniboss tier when the group is cleared.
