// Run against a started local Compose stack. This script never starts or stops services.
const checks = [
  { name: 'direct API and database', url: 'http://127.0.0.1:3000/api/health', health: true },
  { name: 'web app shell', url: 'http://127.0.0.1:4200/', health: false },
  { name: 'web proxy to API and database', url: 'http://127.0.0.1:4200/api/health', health: true },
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
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name} (${url}): ${error.message}`);
    process.exitCode = 1;
  }
}
