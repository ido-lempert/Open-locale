export async function checkCompose({ api, web, stdout = console.log, stderr = console.error }) {
  let exitCode = 0;
  const checks = [
    { name: 'direct API and database', url: `${api}/api/health`, health: true },
    { name: 'web app shell', url: `${web}/`, health: false },
    { name: 'web proxy to API and database', url: `${web}/api/health`, health: true },
  ];

  for (const { name, url, health } of checks) {
    try {
      const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(5_000) });
      if (response.status !== 200) throw new Error(`expected HTTP 200, got ${response.status}`);
      if (health) {
        const data = await response.json().catch(() => null);
        if (data?.status !== 'ok' || data?.db !== 'up') throw new Error('expected health JSON with status=ok and db=up');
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
