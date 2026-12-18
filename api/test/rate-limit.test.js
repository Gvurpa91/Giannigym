// Per-address limits on sign-in, sign-up and recovery: the rules, then the real server.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { clientIp, limiter } from '../rate-limit.js';

const req = (peer, xff) => ({ socket: { remoteAddress: peer }, headers: xff ? { 'x-forwarded-for': xff } : {} });

test('the client is the rightmost public address our proxies added', () => {
  // straight to nginx from the internet
  assert.equal(clientIp(req('172.18.0.3', '203.0.113.5')), '203.0.113.5');
  // Caddy → nginx → api: Caddy's own address is private and skipped
  assert.equal(clientIp(req('172.18.0.3', '203.0.113.5, 172.18.0.4')), '203.0.113.5');
  // whatever the client writes into the header lands on the left and is ignored
  assert.equal(clientIp(req('172.18.0.3', '1.1.1.1, 203.0.113.5')), '203.0.113.5');
  assert.equal(clientIp(req('::ffff:172.18.0.3', '2001:db8::7')), '2001:db8::7');
  // a home network: the address nginx saw
  assert.equal(clientIp(req('172.18.0.3', '192.168.1.20')), '192.168.1.20');
  assert.equal(clientIp(req('127.0.0.1')), '127.0.0.1');
});

test('a window lets max requests through, then says how long to wait, then resets', () => {
  let t = 0;
  const l = limiter({ max: 3, windowMs: 60000, now: () => t });
  assert.deepEqual([l.take('a'), l.take('a'), l.take('a')], [0, 0, 0]);
  assert.equal(l.take('a'), 60);
  assert.equal(l.take('b'), 0, 'another address has its own count');
  t = 30000; assert.equal(l.take('a'), 30);
  t = 60000; assert.equal(l.take('a'), 0);
});

const API = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'gg-rate-'));
const PORT = 4100 + Math.floor(Math.random() * 800);
let srv;
before(async () => {
  fs.writeFileSync(path.join(DATA, 'secret'), crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
  fs.writeFileSync(path.join(DATA, 'db.json'), JSON.stringify({ users: [], creds: [], subs: [], invites: [] }));
  srv = spawn(process.execPath, ['server.js'], { cwd: API, env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, INVITE_ONLY: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((ok, ko) => { srv.stdout.on('data', d => { if (/on :/.test(d)) ok(); }); setTimeout(() => ko(new Error('server did not start')), 8000); });
});
after(() => { srv?.kill(); fs.rmSync(DATA, { recursive: true, force: true }); });

const post = (p, xff, body = {}) => fetch(`http://127.0.0.1:${PORT}${p}`, {
  method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': xff }, body: JSON.stringify(body)
});

test('guessing invite codes is cut off after 20 tries in 10 minutes, per address', async () => {
  const codes = [];
  for (let i = 0; i < 20; i++) codes.push((await post('/api/register/options', '203.0.113.9', { name: 'X', code: 'BAD' + i })).status);
  assert.ok(codes.every(s => s !== 429), String(codes));
  const r = await post('/api/register/options', '203.0.113.9', { name: 'X', code: 'BAD' });
  assert.equal(r.status, 429);
  assert.equal((await r.json()).code, 'rate_limited');
  assert.ok(Number(r.headers.get('retry-after')) > 500);
  // recovery shares the codes limit; a spoofed left-hand address does not get around it
  assert.equal((await post('/api/recover/options', '9.9.9.9, 203.0.113.9', { code: 'x' })).status, 429);
  // someone else is not affected, and neither is signing in
  assert.notEqual((await post('/api/register/options', '198.51.100.4', { name: 'Y', code: 'BAD' })).status, 429);
  assert.notEqual((await post('/api/login/options', '203.0.113.9')).status, 429);
});

test('signing in allows 30 requests in 10 minutes', async () => {
  const st = [];
  for (let i = 0; i < 31; i++) st.push((await post('/api/login/options', '198.51.100.77')).status);
  assert.ok(st.slice(0, 30).every(s => s === 200), String(st));
  assert.equal(st[30], 429);
});
