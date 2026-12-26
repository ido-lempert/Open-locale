import { BadRequestException } from '@nestjs/common';

const MAX_JSON_OBJECT_DEPTH = 100;

export function parseBundleJson(text: string): Record<string, unknown> {
  const json = text.replace(/^\uFEFF/, '');
  let parsed: unknown;
  try { parsed = JSON.parse(json); }
  catch { throw new BadRequestException('Bundle JSON entry must contain valid JSON'); }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new BadRequestException('Bundle JSON entry root must be an object');
  }

  // On syntactically valid JSON, only an object name can be followed by a
  // colon. Scan the original text because JSON.parse keeps only the last value.
  // Use an explicit stack rather than recursing through the uploaded document.
  const scopes: (Set<string> | undefined)[] = [];
  for (let i = 0; i < json.length; i++) {
    const char = json[i];
    if (char === '{' || char === '[') scopes.push(undefined);
    else if (char === '}' || char === ']') scopes.pop();
    else if (char === '"') {
      const start = i++;
      while (json[i] !== '"') i += json[i] === '\\' ? 2 : 1;
      let next = i + 1;
      while (json[next] === ' ' || json[next] === '\t' || json[next] === '\r' || json[next] === '\n') next++;
      if (json[next] !== ':') continue;
      const name = JSON.parse(json.slice(start, i + 1)) as string;
      const names = scopes[scopes.length - 1] ??= new Set<string>();
      if (names.has(name)) throw new BadRequestException('Bundle JSON entry has duplicate object names. Keep only one copy of each name in the same object.');
      names.add(name);
    }
  }
  return parsed as Record<string, unknown>;
}

export function flattenJson(input: Record<string, unknown>, prefix = '', rejected: string[] = []): { flat: Record<string, string>; rejected: string[] } {
  const out: Record<string, string> = Object.create(null);
  const names = new Set<string>();
  const visit = (object: Record<string, unknown>, parent: string, depth: number) => {
    if (depth > MAX_JSON_OBJECT_DEPTH) throw new BadRequestException({ statusCode: 400, code: 'JSON_IMPORT_DEPTH_EXCEEDED',
      message: `Import JSON nesting depth exceeds ${MAX_JSON_OBJECT_DEPTH}` });
    for (const [key, value] of Object.entries(object)) {
      const name = depth > 0 || parent ? `${parent}.${key}` : key;
      if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
        visit(value as Record<string, unknown>, name, depth + 1);
      } else {
        // Dotted and nested spellings may resolve to the same leaf. Never
        // silently choose a winner based on JSON property enumeration order.
        if (names.has(name)) throw new BadRequestException({ statusCode: 400, code: 'JSON_IMPORT_KEY_COLLISION',
          message: 'Import key collision after flattening' });
        names.add(name);
        if (typeof value === 'string') out[name] = value;
        else rejected.push(name);
      }
    }
  };
  visit(input, prefix, 0);
  return { flat: out, rejected };
}

export function unflattenJson(flat: Record<string, unknown>): Record<string, unknown> {
  // A string cannot also hold child properties. Return one complete flat map
  // rather than silently dropping either the parent value or its descendants.
  const names = new Set(Object.keys(flat));
  for (const name of names) {
    const parts = name.split('.');
    if (parts.length - 1 > MAX_JSON_OBJECT_DEPTH) return Object.assign(Object.create(null), flat);
    for (let i = 1; i < parts.length; i++) {
      if (names.has(parts.slice(0, i).join('.'))) return Object.assign(Object.create(null), flat);
    }
  }
  const root: Record<string, unknown> = Object.create(null);
  for (const [name, value] of Object.entries(flat)) {
    const parts = name.split('.');
    let node = root;
    for (const part of parts.slice(0, -1)) {
      if (!Object.prototype.hasOwnProperty.call(node, part) || typeof node[part] !== 'object' || node[part] === null) node[part] = Object.create(null);
      node = node[part] as Record<string, unknown>;
    }
    node[parts[parts.length - 1]] = value;
  }
  return root;
}
