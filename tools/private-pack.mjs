// Prepares your own game pack for the password-protected /download of your own site: node tools/private-pack.mjs [pack file]
// It becomes encrypted parts in dist-private/download. The key stays in dist-private/pack-key.txt and is given to Cloudflare as a secret. For yourself only: never share the password.
import { createCipheriv, createHash, randomBytes } from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..'), home = path.join(root, 'dist-private'), out = path.join(home, 'download'), file = process.argv[2] ?? path.join(home, 'light.ownpack'), PART = 8 << 20, keyFile = path.join(home, 'pack-key.txt');
const pack = fs.readFileSync(file); if (pack.toString('latin1', 0, 8) !== 'OWNPACK1') throw new Error('That is not a game pack.');
if (!fs.existsSync(keyFile)) fs.writeFileSync(keyFile, randomBytes(32).toString('hex')); const key = Buffer.from(fs.readFileSync(keyFile, 'utf8').trim(), 'hex'); if (key.length !== 32) throw new Error('pack-key.txt is damaged.');
const id = createHash('sha256').update(key).update(pack).digest('hex').slice(0, 16), list = path.join(out, 'pack.json'), old = fs.existsSync(list) ? JSON.parse(fs.readFileSync(list, 'utf8')) : null;
if (old?.id === id && old.parts.every(p => fs.existsSync(path.join(out, p.file)))) console.log('The parts are unchanged.'); else {
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true }); const parts = [];
  for (let at = 0, i = 0; at < pack.length; at += PART, i++) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(`${id}/${i}`)), name = `${id}-${String(i).padStart(3, '0')}.bin`; fs.writeFileSync(path.join(out, name), Buffer.concat([c.update(pack.subarray(at, at + PART)), c.final(), c.getAuthTag()])); parts.push({ file: name, iv: iv.toString('base64') }); }
  fs.writeFileSync(list, JSON.stringify({ id, size: pack.length, partSize: PART, parts })); console.log(`${parts.length} encrypted parts, ${(pack.length / 1048576).toFixed(0)} MB.`);
}
