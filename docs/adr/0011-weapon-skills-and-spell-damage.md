# 0011 — Skills come from the weapon, and spells carry their own damage

**Status**: Accepted, not shipped yet (the order of the steps is in [group-combat-and-skills.md](../plans/group-combat-and-skills.md))
**Date**: 2026-11-30

## Context

Group combat needs active skills, and the Mage's damage did not hold up: the wand's base damage was converted to a selected element (Elemental Attunement), and the class level bonus outgrew the item (at level 100 it averages ~150 damage against ~110 for the best wand), so a better wand barely mattered. At the same time any class may equip any weapon, so a skill owned by the class would work with whatever is in hand.

## Decision

1. **The equipped weapon gives the skill.** Swapping the weapon swaps the skill; the skill's level is the character's level for now.
2. **Attacks scale with the weapon.** An attack skill is a percentage of the weapon's damage.
3. **Spells scale with the spell.** Each has a base damage that grows with its level, an effectiveness for flat damage from gear, and a fixed element: `(spell base + gear flat × effectiveness) × (1 + Σincreased)`. Wand and staff lose their base damage and only amplify.
4. **Arcane damage has no element.** Without a skill, the caster's basic attack, _Dardo Arcano_, deals arcane damage: to the player it is non-elemental, so no elemental resistance reduces it. In the code it is **physical** damage, with no damage type of its own, and armor mitigates it. Text shown to the player says "arcane" and "no element", never "physical". The three area spells are the elemental part of the Mage.
5. **Elemental Attunement is removed.**

## Alternatives considered

- **Skills owned by the class.** Rejected: a Warrior would cleave with a bow in hand, and finding a weapon would not change how a character plays.
- **Keeping the wand's base damage.** Rejected: it keeps the conversion and the level bonus that hide the item's value.
- **An element per wand.** Rejected: one button for the Mage, and a second wand carried only for resistant enemies.
- **A separate arcane damage type.** Rejected: it would need its own resistance and modifiers to mean anything; physical already behaves the way arcane should.

## Consequences

- A non-Mage holding a wand casts with it; what limits that is the smaller mana pool.
- `+% physical damage` scales arcane damage. Tooltips of the basic attack have to say so.
- Active skills land before the passive tree, reversing the order in CONTEXT.md → Deep class identity.
