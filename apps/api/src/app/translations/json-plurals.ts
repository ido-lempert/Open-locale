// A JSON value that is an object of CLDR plural categories is how the
// reference product writes a plural key to JSON (its json_string plural
// format). Split those out before the nested-object flattening so the key
// keeps its forms instead of turning into one key per category.

// Every CLDR category, not only the ones this locale can reach: a file
// exported for another locale must fail the plural validation downstream
// rather than silently becoming nested keys.
const CLDR_CATEGORIES = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);

function isPluralObject(value: unknown): value is Record<string, string> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const entries = Object.entries(value as Record<string, unknown>);
  if (!entries.some(([category]) => category === 'other')) return false;
  return entries.every(([category, text]) => CLDR_CATEGORIES.has(category) && typeof text === 'string');
}

export function splitJsonPluralObjects(entries: Record<string, unknown>): {
  entries: Record<string, unknown>;
  plurals: Record<string, Record<string, string>>;
} {
  // Null prototypes: a key named __proto__ is data here, not a prototype.
  const plurals: Record<string, Record<string, string>> = Object.create(null);
  // A plural key whose own name contains dots exports nested, so look for a
  // category object at any depth. The dotted path is the key name.
  const walk = (node: Record<string, unknown>, path: string): Record<string, unknown> => {
    const copy: Record<string, unknown> = Object.create(null);
    for (const [name, value] of Object.entries(node)) {
      const key = path ? `${path}.${name}` : name;
      if (isPluralObject(value)) {
        // The base value stays the "other" form, exactly as the CSV and PO
        // import paths store a plural key.
        plurals[key] = { ...value };
        copy[name] = value.other;
        continue;
      }
      copy[name] = value !== null && typeof value === 'object' && !Array.isArray(value)
        ? walk(value as Record<string, unknown>, key)
        : value;
    }
    return copy;
  };
  return { entries: walk(entries, ''), plurals };
}
