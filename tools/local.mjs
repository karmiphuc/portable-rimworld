// Finds test tools that are not part of this project. Set PLAYWRIGHT_CORE or WRANGLER_JS, or put the same names in work/local.json, which is never committed.
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const file = path.resolve(import.meta.dirname, '../work/local.json'), own = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
export const local = name => process.env[name] ?? own[name];
export const playwright = () => { try { return createRequire(import.meta.url)(local('PLAYWRIGHT_CORE') ?? 'playwright-core'); } catch (e) { throw new Error('playwright-core not found. Set PLAYWRIGHT_CORE to its folder. ' + e.message.split('\n')[0]); } };
