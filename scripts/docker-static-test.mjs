// Static verification of the Docker packaging. The dev sandbox has no Docker
// daemon, so the compose stack cannot be EXECUTED here; what can be proven
// statically is that every file and variable the stack references exists and
// that the wiring matches the app's actual boot requirements (production boot
// fails closed without JWT_SECRET and TOTP_ENCRYPTION_KEY; nginx proxies /api
// to the api service; Dockerfile COPY sources exist in the repo).
// Run: node scripts/docker-static-test.mjs
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
let failures = 0;
process.exitCode = 1;
function check(name, cond, extra = '') {
  if (cond) console.log(`PASS ${name}`);
  else { failures += 1; console.log(`FAIL ${name} ${extra}`); }
}

const compose = readFileSync(join(root, 'docker-compose.yml'), 'utf8');
const envExample = readFileSync(join(root, '.env.example'), 'utf8');
const apiDockerfile = readFileSync(join(root, 'apps/api/Dockerfile'), 'utf8');
const webDockerfile = readFileSync(join(root, 'apps/web/Dockerfile'), 'utf8');
const nginx = readFileSync(join(root, 'apps/web/nginx.conf'), 'utf8');
const dockerignore = readFileSync(join(root, '.dockerignore'), 'utf8');

// --- compose wiring ---
const apiConfig = compose.split(/^  api:$/m)[1]?.split(/^  web:$/m)[0] ?? '';
check('compose keeps PostgreSQL inputs separate in the API environment',
  ['POSTGRES_USER', 'POSTGRES_PASSWORD', 'POSTGRES_DB'].every(key => apiConfig.includes(`${key}: ` + '${' + key + ':?')) &&
  !apiConfig.includes('DATABASE_URL:'));
check('compose passes JWT_SECRET to api', /JWT_SECRET: \$\{JWT_SECRET[:}]/.test(compose));
check('compose passes TOTP_ENCRYPTION_KEY to api (production boot fails closed without it)', /TOTP_ENCRYPTION_KEY: \$\{TOTP_ENCRYPTION_KEY[:}]/.test(compose));
check('compose passes CORS_ORIGIN to api', /CORS_ORIGIN:/.test(compose));
check('compose api healthcheck hits the real health route', compose.includes('/api/health'));
check('compose db healthcheck uses TCP and quotes container-scoped values',
  compose.includes(`pg_isready -h 127.0.0.1 -U "$\${POSTGRES_USER}" -d "$\${POSTGRES_DB}"`));
check('compose api waits for a healthy db', /depends_on:\s*\n\s*db:\s*\n\s*condition: service_healthy/.test(compose));
check('compose web waits for a healthy api', /web:[\s\S]*?api:\s*\n\s*condition: service_healthy/.test(compose));
check('compose references the api Dockerfile', compose.includes('apps/api/Dockerfile'));
check('compose references the web Dockerfile', compose.includes('apps/web/Dockerfile'));

// Every ${VAR} the compose file substitutes must be documented in .env.example.
const vars = [...new Set([...compose.matchAll(/\$\{([A-Z_]+)(:[-?][^}]*)?\}/g)].map((m) => m[1]))];
const missing = vars.filter((v) => !new RegExp(`^${v}=`, 'm').test(envExample));
check('every compose variable is documented in .env.example', missing.length === 0, `missing: ${missing.join(',')}`);

// --- Dockerfile COPY sources exist (build context paths are relative to root) ---
for (const [file, content] of [['apps/api/Dockerfile', apiDockerfile], ['apps/web/Dockerfile', webDockerfile]]) {
  const copies = [...content.matchAll(/^COPY (?!--from)(\S+(?: \S+)*?) (\S+)$/gm)];
  const missingSrc = [];
  for (const m of copies) {
    for (const src of m[1].split(' ')) {
      if (!existsSync(join(root, src))) missingSrc.push(src);
    }
  }
  check(`${file} COPY sources all exist`, missingSrc.length === 0, `missing: ${missingSrc.join(',')}`);
}

// --- Dockerfile/runtime coherence ---
const [apiBuildStage, apiRuntimeStage] = apiDockerfile.split(/^FROM /m).slice(1);
const apiStartup = readFileSync(join(root, 'apps/api/docker-start.sh'), 'utf8');
const installOpenSsl = /^RUN apk add --no-cache openssl$/m;
const buildOpenSsl = apiBuildStage?.search(installOpenSsl) ?? -1;
const generatePrisma = apiBuildStage?.indexOf('prisma generate') ?? -1;
check('api build installs openssl before npm and Prisma generation', buildOpenSsl >= 0 &&
  generatePrisma > buildOpenSsl && apiBuildStage.indexOf('npm ci') > buildOpenSsl);
check('api runtime stage installs openssl (prisma engines on alpine)', installOpenSsl.test(apiRuntimeStage ?? ''));
check('api runtime uses the shared startup script',
  apiRuntimeStage?.includes('COPY apps/api/docker-start.sh ./docker-start.sh') &&
  apiRuntimeStage?.includes('CMD ["sh", "docker-start.sh"]'));
check('api runtime runs the bundled Prisma migrate before serving',
  apiStartup.includes('./node_modules/.bin/prisma migrate deploy') &&
  apiStartup.indexOf('migrate deploy') < apiStartup.indexOf('exec node dist/main.js'));
check('api startup fails closed then replaces the migration shell for shutdown signals',
  apiStartup.includes('set -eu') && /^exec node dist\/main\.js$/m.test(apiStartup));
check('api runtime copies the database URL helper', apiRuntimeStage?.includes('COPY apps/api/docker-database-url.cjs ./docker-database-url.cjs'));
check('api build stage generates the prisma client', apiDockerfile.includes('prisma generate'));
check('api runtime copies the built nx output', apiDockerfile.includes('/app/dist/apps/api'));
check('web runtime copies the Angular browser bundle', webDockerfile.includes('/app/dist/apps/web/browser'));

// --- nginx ---
for (const prefix of ['api', 'embed']) {
  const location = new RegExp(`location /${prefix}/ \\{([^}]*)\\}`).exec(nginx)?.[1] ?? '';
  check(`nginx proxies /${prefix}/ to the API without rewriting the path`, /^\s*proxy_pass http:\/\/api:3000;/m.test(location));
}
const bundleProxy = nginx.match(/location ~ \^\/api\/projects\/\[\^\/\]\+\/import-bundle\/\[\^\/\]\+\$ \{([^}]*)\}/)?.[1] ?? '';
check('nginx permits 40 MiB only at the ZIP import route and preserves the upstream path',
  /^\s*client_max_body_size 40m;/m.test(bundleProxy) && /^\s*proxy_pass http:\/\/api:3000;/m.test(bundleProxy) &&
  (nginx.match(/\bclient_max_body_size\b/g) ?? []).length === 1);
check('nginx SPA fallback serves index.html', nginx.includes('try_files $uri $uri/ /index.html'));

// --- build context hygiene ---
for (const entry of ['node_modules', 'dist', '.git']) {
  check(`.dockerignore excludes ${entry}`, new RegExp(`^${entry.replace('.', '\\.')}$`, 'm').test(dockerignore));
}

const ignoreRules = dockerignore.split(/\r?\n/).map(line => line.trim());
for (const rule of ['**/.env', '**/.env.*', '**/*.sql']) {
  check(`.dockerignore excludes ${rule}`, ignoreRules.includes(rule));
}
for (const [allow, deny] of [['!**/.env.example', '**/.env.*'], ['!prisma/migrations/**/*.sql', '**/*.sql']]) {
  check(`.dockerignore restores ${allow.slice(1)} after ${deny}`, ignoreRules.includes(deny) && ignoreRules.indexOf(allow) > ignoreRules.indexOf(deny));
}

// --- hardening (slice 7) ---
for (const v of ['POSTGRES_USER', 'POSTGRES_PASSWORD', 'POSTGRES_DB', 'JWT_SECRET', 'TOTP_ENCRYPTION_KEY']) {
  check(`compose requires ${v} (no silent empty/default)`, compose.includes('${' + v + ':?'));
}
check('compose has no inline default for secrets', !/\$\{(POSTGRES_PASSWORD|JWT_SECRET|TOTP_ENCRYPTION_KEY):-/.test(compose));
check('compose db port bound to loopback only', compose.includes('"127.0.0.1:5432:5432"') && !/- "5432:5432"/.test(compose));
check('compose sets NODE_ENV=production for api', /NODE_ENV: production/.test(compose));
check('compose web has a healthcheck', /web:[\s\S]*?healthcheck:/.test(compose));
check('compose every service restarts unless-stopped', (compose.match(/restart: unless-stopped/g) ?? []).length === 3);
check('docs/DEPLOYMENT.md exists and covers secrets and healthchecks', existsSync(join(root, 'docs/DEPLOYMENT.md')) && /openssl rand/.test(readFileSync(join(root, 'docs/DEPLOYMENT.md'), 'utf8')));

console.log(failures ? `docker-static: ${failures} FAILURES` : 'docker-static pass complete');
process.exit(failures ? 1 : 0);
