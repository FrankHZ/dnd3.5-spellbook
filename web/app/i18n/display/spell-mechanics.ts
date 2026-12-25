import {
  SPELL_RESISTANCE_PHRASES,
  SPELL_SAVING_THROW_PHRASES,
  type SpellMechanicDetailFacet,
  type SpellMechanicDetailMetadata,
} from "@dnd/contracts";

export type SpellMechanicField = keyof SpellMechanicDetailMetadata;

export type SpellMechanicDisplayTranslator = (
  key: string,
  options: { defaultValue: string; ns: "spell-mechanic-vocabulary" } & Record<
    string,
    string | number
  >,
) => string;

type DisplayOptions = {
  field: SpellMechanicField;
  raw: string | null | undefined;
  facet: SpellMechanicDetailFacet | undefined;
  language: string;
  t: SpellMechanicDisplayTranslator;
};

// A filter category alone cannot distinguish complete phrases.
const DISPLAY_PHRASES: Partial<
  Record<SpellMechanicField, ReadonlyMap<string, string>>
> = {
  savingThrow: SPELL_SAVING_THROW_PHRASES,
  spellResistance: SPELL_RESISTANCE_PHRASES,
  target: new Map([
    ["You", "you"],
    ["One creature", "one-creature"],
    ["Creature touched", "creature-touched"],
    ["One living creature", "one-living-creature"],
    ["Living creature touched", "living-creature-touched"],
    ["Weapon touched", "weapon-touched"],
    ["Caster", "caster"],
    ["Allies in a 20-ft.-radius burst", "allies-burst"],
    ["Animal touched", "animal-touched"],
    ["Construct touched", "construct-touched"],
    ["Creature or object touched", "creature-or-object-touched"],
    ["Dead creature touched", "dead-creature-touched"],
    ["Familiar touched", "familiar-touched"],
    ["Flask of water touched", "water-touched"],
    ["Living creature", "living-creature"],
    ["Living creature with necrotic cyst", "necrotic-cyst"],
    ["Object touched", "object-touched"],
    ["One animal", "one-animal"],
    ["One construct", "one-construct"],
    ["One creature or object", "one-creature-or-object"],
    ["One creature touched", "one-creature-touched"],
    ["One creature/level", "creature-per-level"],
    [
      "One creature/level in a 20-ft.-radius burst centered on you",
      "creature-per-level-burst",
    ],
    [
      "One creature/level, no two of which are more than 30 ft. apart",
      "creature-per-level-apart",
    ],
    [
      "One creature/level, no two of which can be more than 30 ft. apart",
      "creature-per-level-apart",
    ],
    ["One dragonmarked creature", "dragonmarked"],
    ["One humanoid", "humanoid"],
    ["One humanoid creature", "humanoid"],
    ["One interplanar gate or portal", "gate-or-portal"],
    ["One living creature touched", "one-living-creature-touched"],
    ["One living creature with 100 hp or less", "living-creature-hp"],
    ["One masterwork arrow or bolt", "masterwork-ammunition"],
    [
      "One or more creatures, no two of which can be more than 30 ft. apart",
      "creatures-apart",
    ],
    ["One portal", "portal"],
    ["One weapon", "one-weapon"],
    ["One willing creature", "willing-creature"],
    ["Up to one creature/level", "up-to-creature-per-level"],
    ["Willing creature touched", "willing-creature-touched"],
    ["Willing living creature touched", "willing-living-creature-touched"],
    [
      "You and touched objects or other touched willing creatures",
      "you-and-touched",
    ],
    ["Your breath weapon", "breath-weapon"],
  ]),
  effect: new Map([
    ["Ray", "ray"],
    ["Magical sensor", "magical-sensor"],
    ["One summoned creature", "one-summoned-creature"],
    ["Fog spreads in 20-ft. radius, 20 ft. high", "fog"],
    [
      "One or more conjured ice creatures, no two of which can be more than 30 ft. apart",
      "ice-creatures-apart",
    ],
    [
      "One or more creatures, no two of which can be more than 30 ft. apart",
      "creatures-apart",
    ],
    [
      "One or more summoned creatures, no two of which can be more than 30 ft. apart",
      "summoned-apart",
    ],
    ["One orb of acid", "acid-orb"],
    ["One orb of cold", "cold-orb"],
    ["One orb of electricity", "electricity-orb"],
    ["One orb of fire", "fire-orb"],
    ["One orb of sonic energy", "sonic-orb"],
    [
      "Two or more summoned creatures, no two of which can be more than 30 ft. apart",
      "two-summoned-apart",
    ],
  ]),
  area: new Map([
    ["Cone", "cone"],
    ["Cone-shaped burst", "cone-shaped-burst"],
    ["Cone-shaped emanation", "cone-shaped-emanation"],
    ["10-ft.-radius burst", "burst-10"],
    ["10-ft.-radius burst centered on you", "burst-10-self"],
    ["10-ft.-radius emanation centered on you", "emanation-10-self"],
    ["10-ft.-radius emanation, centered on you", "emanation-10-self"],
    ["10-ft.-radius spread", "spread-10"],
    ["100-ft.-radius emanation", "emanation-100"],
    ["15-ft.-radius spread", "spread-15"],
    ["20-ft.-radius burst", "burst-20"],
    ["20-ft.-radius emanation", "emanation-20"],
    [
      "20-ft.-radius emanation centered on a point in space",
      "emanation-20-point",
    ],
    ["20-ft.-radius emanation centered on you", "emanation-20-self"],
    ["20-ft.-radius spread", "spread-20"],
    ["30-ft.-radius emanation centered on you", "emanation-30-self"],
    ["30-ft.-radius spread", "spread-30"],
    ["40-ft.-radius spread", "spread-40"],
    ["60-ft.-radius emanation centered on you", "emanation-60-self"],
    ["Cylinder (20-ft. radius, 20 ft. high)", "cylinder"],
    ["Up to two 10-ft. cubes/level (S)", "shapeable-cubes"],
  ]),
  duration: new Map([
    ["Concentration + 1 round/level", "concentration-plus-round-per-level"],
    ["Concentration, up to 1 round/level", "concentration-round-limit"],
    [
      "Concentration, up to 1 round/level (D)",
      "concentration-round-limit-dismissible",
    ],
    [
      "Concentration (maximum of 1 round/level) plus 1 round",
      "concentration-round-limit-plus-round",
    ],
    [
      "Concentration, up to 1 round/level + 1 round",
      "concentration-round-limit-plus-round",
    ],
    [
      "Concentration, up to 10 min./level (D)",
      "concentration-ten-minute-limit-dismissible",
    ],
    ["One day/level", "day-per-level"],
    ["One day/level (D)", "day-per-level-dismissible"],
    ["End of turn", "end-of-turn"],
    [
      "1 hour/level (D) or until discharged",
      "hour-per-level-dismissible-or-discharged",
    ],
    [
      "1 hour/level (D) or until expended",
      "hour-per-level-dismissible-or-expended",
    ],
    ["1 hour/level or until discharged", "hour-per-level-or-discharged"],
    ["Instantaneous; see text", "instantaneous-see-text"],
    ["1 minute/level or until discharged", "minute-per-level-or-discharged"],
    ["Permanent; see text", "permanent-see-text"],
    ["Permanent until discharged", "permanent-until-discharged"],
    [
      "Permanent until discharged (D)",
      "permanent-until-discharged-dismissible",
    ],
    ["Permanent until triggered", "permanent-until-triggered"],
    [
      "Permanent until triggered, then 1 round/level",
      "permanent-until-triggered-then-round-per-level",
    ],
    ["1d4+1 rounds", "random-rounds"],
    ["1 round/level (D); see text", "round-per-level-dismissible-see-text"],
    ["1 round/level or until discharged", "round-per-level-or-discharged"],
    ["1 round/level, or until discharged", "round-per-level-or-discharged"],
    [
      "1 round/level or until discharged (D)",
      "round-per-level-or-discharged-dismissible",
    ],
    ["1 round/level; see text", "round-per-level-see-text"],
    ["1 round/3 levels", "round-per-three-levels"],
    ["1 round/2 levels", "round-per-two-levels"],
    ["Stance", "stance"],
    [
      "10 minutes/level or until discharged",
      "ten-minutes-per-level-or-discharged",
    ],
  ]),
  range: new Map([
    ["Melee attack", "melee-attack"],
    ["Personal or touch", "personal-or-touch"],
    ["Personal and touch", "personal-and-touch"],
  ]),
};

const ACTION_CATEGORIES = new Set([
  "immediate_action",
  "swift_action",
  "free_action",
  "standard_action",
  "full_round_action",
]);

const SIMPLE_RANGES = new Map([
  ["personal", "Personal"],
  ["touch", "Touch"],
  ["close", "Close (25 ft. + 5 ft./2 levels)"],
  ["medium", "Medium (100 ft. + 10 ft./level)"],
  ["long", "Long (400 ft. + 40 ft./level)"],
  ["unlimited", "Unlimited"],
]);

const SIMPLE_DURATION_CATEGORIES = new Set([
  "instantaneous",
  "permanent",
  "concentration",
]);

const SAVING_THROW_CATEGORIES = new Set([
  "none",
  "fortitude",
  "reflex",
  "will",
]);

function keySegment(value: string) {
  return value.replaceAll("_", "-");
}

function translate(
  t: SpellMechanicDisplayTranslator,
  key: string,
  fallback: string,
  options?: Record<string, string | number>,
) {
  const value = t(`mechanics.values.${key}`, {
    defaultValue: fallback,
    ns: "spell-mechanic-vocabulary",
    ...options,
  });
  return value.trim() || fallback;
}

function hasFlag(facet: SpellMechanicDetailFacet, key: string) {
  return facet.flags[key] === true;
}

function formatAmountUnit(
  facet: SpellMechanicDetailFacet,
  t: SpellMechanicDisplayTranslator,
) {
  if (facet.amount === null || !facet.unit) return null;
  const unit = translate(t, `units.${keySegment(facet.unit)}`, facet.unit);
  return translate(t, "templates.amount-unit", `${facet.amount}${unit}`, {
    amount: facet.amount,
    unit,
  });
}

function appendParenthetical(
  base: string,
  notes: string[],
  t: SpellMechanicDisplayTranslator,
) {
  if (notes.length === 0) return base;
  const separator = translate(t, "separators.list", ", ");
  return translate(
    t,
    "templates.parenthetical",
    `${base} (${notes.join(separator)})`,
    {
      base,
      notes: notes.join(separator),
    },
  );
}

function formatCastingTime(
  facet: SpellMechanicDetailFacet,
  t: SpellMechanicDisplayTranslator,
) {
  if (ACTION_CATEGORIES.has(facet.category) && facet.amount !== null) {
    const action = translate(
      t,
      `actions.${keySegment(facet.category)}`,
      facet.category,
    );
    return translate(t, "templates.amount-action", `${facet.amount}${action}`, {
      amount: facet.amount,
      action,
    });
  }
  if (["round", "minute", "hour"].includes(facet.category)) {
    return formatAmountUnit(facet, t);
  }
  return null;
}

function formatRange(
  facet: SpellMechanicDetailFacet,
  t: SpellMechanicDisplayTranslator,
) {
  if (SIMPLE_RANGES.get(facet.category) === facet.normalizedText) {
    return translate(t, `ranges.${keySegment(facet.category)}`, facet.category);
  }
  if (facet.category === "fixed") return formatAmountUnit(facet, t);
  return null;
}

function formatDuration(
  facet: SpellMechanicDetailFacet,
  t: SpellMechanicDisplayTranslator,
) {
  // A newer API may send a complete phrase this vocabulary does not know.
  // Never shorten an unfamiliar value to its filter category.
  const { amount, unit, category, normalizedText } = facet;
  const suffix = hasFlag(facet, "dismissible") ? " (D)" : "";
  let value: string | null = null;
  if (SIMPLE_DURATION_CATEGORIES.has(category)) {
    if (normalizedText?.toLowerCase() !== (category + suffix).toLowerCase()) {
      return null;
    }
    value = translate(
      t,
      `durations.${keySegment(facet.category)}`,
      facet.category,
    );
  } else if (category === "timed") {
    if (amount === null || !unit || !/^(round|minute|hour|day)$/.test(unit)) {
      return null;
    }
    const perLevel = hasFlag(facet, "perLevel");
    const base = `${amount} ${unit}${amount === 1 ? "" : "s"}`;
    if (normalizedText !== base + (perLevel ? "/level" : "") + suffix) {
      return null;
    }
    value = formatAmountUnit(facet, t);
    if (value && perLevel) {
      value = translate(t, "templates.per-level", `${value}/level`, { value });
    }
  }
  if (!value) return null;

  const notes = [
    hasFlag(facet, "dismissible")
      ? translate(t, "flags.dismissible", "Dismissible")
      : null,
    hasFlag(facet, "discharge")
      ? translate(t, "flags.discharge", "Discharge")
      : null,
  ].filter((note): note is string => note !== null);
  return appendParenthetical(value, notes, t);
}

// A newer API can supply an unfamiliar phrase with a familiar category.
// Only format flags when they account for the entire canonical value.
function matchesSimpleOutcome(facet: SpellMechanicDetailFacet) {
  if (!facet.flags) return false;
  const qualifiers = ["negates", "partial", "half"].filter((key) =>
    hasFlag(facet, key),
  );
  if (
    qualifiers.length > 1 ||
    (qualifiers.length > 0 && ["none", "yes", "no"].includes(facet.category))
  ) {
    return false;
  }
  const base = [facet.category, ...qualifiers].join(" ");
  const text = facet.normalizedText?.toLowerCase();
  const harmless = hasFlag(facet, "harmless");
  const object = hasFlag(facet, "object");
  if (harmless && object) {
    return (
      text === base + " (harmless, object)" ||
      text === base + " (object, harmless)"
    );
  }
  return text === base + (harmless ? " (harmless)" : object ? " (object)" : "");
}

function formatSavingThrow(
  facet: SpellMechanicDetailFacet,
  t: SpellMechanicDisplayTranslator,
) {
  if (
    !SAVING_THROW_CATEGORIES.has(facet.category) ||
    !matchesSimpleOutcome(facet)
  ) {
    return null;
  }
  let value = translate(
    t,
    `saving-throws.${keySegment(facet.category)}`,
    facet.category,
  );
  const qualifier = hasFlag(facet, "negates")
    ? translate(t, "qualifiers.negates", "negates")
    : hasFlag(facet, "partial")
      ? translate(t, "qualifiers.partial", "partial")
      : hasFlag(facet, "half")
        ? translate(t, "qualifiers.half", "half")
        : null;
  if (qualifier) {
    value = translate(t, "templates.qualified", `${value} ${qualifier}`, {
      base: value,
      qualifier,
    });
  }

  const notes = [
    hasFlag(facet, "harmless")
      ? translate(t, "flags.harmless", "Harmless")
      : null,
    hasFlag(facet, "object") ? translate(t, "flags.object", "Object") : null,
  ].filter((note): note is string => note !== null);
  return appendParenthetical(value, notes, t);
}

function formatSpellResistance(
  facet: SpellMechanicDetailFacet,
  t: SpellMechanicDisplayTranslator,
) {
  if (!["yes", "no"].includes(facet.category) || !matchesSimpleOutcome(facet)) {
    return null;
  }
  const value = translate(
    t,
    `spell-resistances.${keySegment(facet.category)}`,
    facet.category,
  );
  const notes = [
    hasFlag(facet, "harmless")
      ? translate(t, "flags.harmless", "Harmless")
      : null,
    hasFlag(facet, "object") ? translate(t, "flags.object", "Object") : null,
  ].filter((note): note is string => note !== null);
  return appendParenthetical(value, notes, t);
}

function formatChineseCompleteValue(
  field: SpellMechanicField,
  facet: SpellMechanicDetailFacet,
  t: SpellMechanicDisplayTranslator,
) {
  switch (field) {
    case "castingTime":
      return formatCastingTime(facet, t);
    case "range":
      return formatRange(facet, t);
    case "duration":
      return formatDuration(facet, t);
    case "savingThrow":
      return formatSavingThrow(facet, t);
    case "spellResistance":
      return formatSpellResistance(facet, t);
    case "target":
    case "area":
      return null;
    case "effect": {
      const wall = facet.normalizedText?.match(
        /^A straight wall whose area is up to one (10)-ft\. square\/level or a sphere or hemisphere with a radius of up to (5) ft\.\/(2) levels$/,
      );
      if (!wall) return null;
      return translate(t, "phrases.effect.wall-or-sphere", wall[0], {
        side: wall[1],
        radius: wall[2],
        levels: wall[3],
      });
    }
  }
}

export function getSpellMechanicDisplayValue({
  field,
  raw,
  facet,
  language,
  t,
}: DisplayOptions) {
  const chinese = language.toLowerCase().startsWith("zh");
  const translation = facet?.translationZh;
  if (
    chinese &&
    (facet?.displayCoverage === "partial" || facet?.displayCoverage === "review") &&
    facet.normalizedText === null &&
    translation &&
    translation.rawText === raw &&
    typeof translation.text === "string" &&
    translation.text.trim()
  ) {
    return translation.text;
  }
  if (facet?.displayCoverage !== "complete" || !facet.normalizedText) {
    return raw;
  }
  if (!chinese) {
    return facet.normalizedText;
  }
  if (facet.normalizedText === "See text") {
    return translate(t, "phrases.see-text", raw ?? facet.normalizedText);
  }
  const phrase = DISPLAY_PHRASES[field]?.get(facet.normalizedText);
  if (phrase) {
    const fieldKey = field.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase());
    return translate(
      t,
      `phrases.${fieldKey}.${phrase}`,
      raw ?? facet.normalizedText,
    );
  }
  return formatChineseCompleteValue(field, facet, t) ?? raw;
}
