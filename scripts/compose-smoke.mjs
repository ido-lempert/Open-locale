// Run against a started local Compose stack. This script never starts or stops services.
import { checkCompose } from './lib/compose-smoke.mjs';

process.exitCode = await checkCompose({ api: 'http://127.0.0.1:3000', web: 'http://127.0.0.1:4200' });
