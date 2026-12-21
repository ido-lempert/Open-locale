// Keep this check aligned with CLI JSON push and the API JSON ZIP importer.
// Call only after validating syntax with JSON.parse.
export function hasDuplicateJsonNames(json: string): boolean {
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
      if (names.has(name)) return true;
      names.add(name);
    }
  }
  return false;
}
