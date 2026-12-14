export async function checkCompose({ api, web, stdout = console.log, stderr = console.error }) {
  let exitCode = 0;
  const checks = [
    { name: 'direct API and database', url: `${api}/api/health`, kind: 'health' },
    { name: 'web app shell', url: `${web}/`, kind: 'web' },
    { name: 'web login deep link', url: `${web}/login`, kind: 'web' },
    { name: 'web proxy to API and database', url: `${web}/api/health`, kind: 'health' },
    { name: 'web proxy to in-context editor host script', url: `${web}/embed/host.js`, kind: 'embed' },
  ];

  for (const { name, url, kind } of checks) {
    try {
      const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(5_000) });
      if (response.status !== 200) throw new Error(`expected HTTP 200, got ${response.status}`);
      if (kind === 'health') {
        const data = await response.json().catch(() => null);
        if (data?.status !== 'ok' || data?.db !== 'up') throw new Error('expected health JSON with status=ok and db=up');
      } else if (kind === 'embed') {
        const mime = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
        const script = await response.text();
        if (!['application/javascript', 'text/javascript'].includes(mime) || !script.includes('window.OpenLocaleEmbed =')) {
          throw new Error('expected Open-locale host JavaScript, not a web fallback');
        }
      } else {
        const page = await response.text();
        if (!/<ol-root(?:\s|>)/i.test(page)) throw new Error('Open-locale app shell is missing');
      }
      stdout(`PASS ${name}`);
    } catch (error) {
      stderr(`FAIL ${name} (${url}): ${error.message}`);
      exitCode = 1;
    }
  }
  return exitCode;
}
