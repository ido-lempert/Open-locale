const fetchLocal = url => fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(5_000) });
const isJavaScript = response => ['application/javascript', 'text/javascript'].includes(
  response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase());

export async function checkCompose({ api, web, stdout = console.log, stderr = console.error }) {
  let exitCode = 0;
  const checks = [
    { name: 'direct API and database', url: `${api}/api/health`, kind: 'health' },
    { name: 'direct API liveness', url: `${api}/api/live`, kind: 'live' },
    { name: 'web app shell', url: `${web}/`, kind: 'web-entry' },
    { name: 'web login deep link', url: `${web}/login`, kind: 'web' },
    { name: 'web proxy to API and database', url: `${web}/api/health`, kind: 'health' },
    { name: 'web proxy to API liveness', url: `${web}/api/live`, kind: 'live' },
    { name: 'web proxy to in-context editor host script', url: `${web}/embed/host.js`, kind: 'embed' },
  ];

  for (const { name, url, kind } of checks) {
    try {
      const response = await fetchLocal(url);
      if (response.status !== 200) throw new Error(`expected HTTP 200, got ${response.status}`);
      if (kind === 'health' || kind === 'live') {
        const data = await response.json().catch(() => null);
        if (kind === 'health' && (data?.status !== 'ok' || data?.db !== 'up')) {
          throw new Error('expected health JSON with status=ok and db=up');
        }
        if (kind === 'live' && (data?.status !== 'ok' || Object.hasOwn(data, 'db'))) {
          throw new Error('expected process-only liveness JSON with status=ok');
        }
        const directives = (response.headers.get('cache-control') ?? '').toLowerCase().split(',').map(value => value.trim());
        if (!directives.includes('no-store')) throw new Error(`expected ${kind} endpoint to be no-store`);
      } else if (kind === 'embed') {
        const script = await response.text();
        if (!isJavaScript(response) || !script.includes('window.OpenLocaleEmbed =')) {
          throw new Error('expected Open-locale host JavaScript, not a web fallback');
        }
      } else {
        const page = await response.text();
        if (!/<ol-root(?:\s|>)/i.test(page)) throw new Error('Open-locale app shell is missing');
        if (kind === 'web-entry') {
          // Angular emits a basename here; do not follow arbitrary URLs from the page.
          const bundle = /<script\b[^>]*?\ssrc\s*=\s*["'](main-[a-z0-9_-]+\.js)["']/i.exec(page)?.[1];
          if (!bundle) throw new Error('Angular entry bundle is missing from the app shell');
          const asset = await fetchLocal(`${web}/${bundle}`);
          const valid = asset.status === 200 && isJavaScript(asset) && Boolean((await asset.text()).trim());
          if (!valid) {
            await asset.body?.cancel().catch(() => {});
            throw new Error('expected the Angular entry bundle as JavaScript');
          }
        }
      }
      stdout(`PASS ${name}`);
    } catch (error) {
      stderr(`FAIL ${name} (${url}): ${error.message}`);
      exitCode = 1;
    }
  }
  return exitCode;
}
