// A vault.json or settings.json that parses but has the wrong shape must not stop the service
// or hide the rows that are fine. A website-login or Mac-guard file that throws is skipped at start.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const data = fs.mkdtempSync(path.join(os.tmpdir(), 'td-badshape-'));
process.env.TASKDESK_DATA = data;
process.on('exit', () => fs.rmSync(data, { recursive: true, force: true }));

const kept = {
  id: 'a1',
  provider: 'google',
  email: 'kept@acme.example',
  addedAt: 1,
  connector: 'google-kept',
};
fs.writeFileSync(
  path.join(data, 'vault.json'),
  JSON.stringify({
    accounts: { alice: [null, kept], bob: [null] },
    grants: [
      null,
      'nope',
      {},
      {
        id: 'g-pending',
        person: 'alice',
        taskId: 't-keep',
        taskTitle: 'Keep',
        account: 'a1',
        mode: 'read',
        reason: 'read the mail',
        minutes: 5,
        createdAt: 1,
        state: 'pending',
        calls: [null, { at: 1, tool: 'list', status: 'ok' }],
      },
      {
        id: 'g-active',
        person: 'alice',
        taskId: 't-live',
        taskTitle: 'Live',
        account: 'a1',
        reason: 'was live',
        minutes: 5,
        createdAt: 1,
        state: 'active',
        calls: [],
      },
    ],
  }),
);
fs.writeFileSync(path.join(data, 'site-logins.json'), JSON.stringify({ people: {}, grants: [null] }));
fs.writeFileSync(path.join(data, 'mac-guard.json'), JSON.stringify([null]));
fs.writeFileSync(path.join(data, 'settings.json'), 'null');

const vault = await import('./vault.ts');
const settings = await import('./settings.ts');
const { closeAtStart } = await import('./taskapprovals.ts');

describe('a file that parses with the wrong shape', { concurrency: 1 }, () => {
  test('a grant that is not an object is skipped; the real ones stay', () => {
    assert.deepEqual(vault.openGrantTaskIds(), ['t-keep']);
    const pending = vault.getGrant('g-pending');
    assert.equal(pending?.state, 'pending');
    assert.deepEqual(pending?.calls, [{ at: 1, tool: 'list', status: 'ok' }]);
    // A restart ends an access that was live. It is not dropped with the bad rows.
    assert.equal(vault.getGrant('g-active')?.state, 'ended');
    assert.equal(vault.getGrant('g-active')?.endedBy, 'restart');
    assert.equal(vault.accountsOf('alice').length, 1);
    assert.equal(vault.accountsOf('alice')[0]?.email, 'kept@acme.example');
    assert.deepEqual(vault.accountsOf('bob'), []);
  });

  test('adding an account still works when the saved list was only null', () => {
    const a = vault._addAccount('bob', 'google', 'bob@acme.example');
    const disk = JSON.parse(fs.readFileSync(vault._file, 'utf8')) as { accounts: { bob: { id: string }[] } };
    assert.equal(disk.accounts.bob.length, 1);
    assert.equal(disk.accounts.bob[0]?.id, a.id);
    assert.equal(vault.findAccount('bob', 'bob@acme.example')?.id, a.id);
  });

  test('accounts saved as a list become an object, so a new account is not lost', async () => {
    fs.writeFileSync(vault._file, JSON.stringify({ accounts: [], grants: [] }));
    const again = await import(`./vault.ts?list=${Date.now()}`);
    const a = again._addAccount('alice', 'google', 'me@acme.example');
    const disk = JSON.parse(fs.readFileSync(again._file, 'utf8')) as { accounts: { alice?: { id: string }[] } };
    assert.ok(!Array.isArray(disk.accounts));
    assert.equal(disk.accounts.alice?.[0]?.id, a.id);
  });

  test('settings that are null, or a name that is not a string, still read', async () => {
    const empty = settings.getSettings();
    assert.equal(typeof empty.name, 'string');
    assert.ok(empty.name.length > 0);
    assert.equal(empty.onlyMine, false);

    let n = 0;
    const read = async (json: string) => {
      fs.writeFileSync(path.join(data, 'settings.json'), json);
      const m = await import(`./settings.ts?n=${++n}`);
      return m.getSettings();
    };
    const numbered = await read(JSON.stringify({ name: 123, onlyMine: true }));
    assert.equal(typeof numbered.name, 'string');
    assert.notEqual(numbered.name, '123');
    assert.equal(numbered.onlyMine, true);
    for (const name of [[], {}, true]) {
      const s = await read(JSON.stringify({ name, onlyMine: true }));
      assert.equal(typeof s.name, 'string');
      assert.ok(s.name.length > 0);
      assert.equal(s.onlyMine, true);
    }
    const ana = await read(JSON.stringify({ name: 'Ana', onlyMine: false }));
    assert.equal(ana.name, 'Ana');
    assert.equal(ana.onlyMine, false);
  });

  test('closeAtStart does not throw when a website-login or Mac-guard entry is null', () => {
    // The pending grant's task is not on disk, so start closes that one. The null rows only log.
    assert.ok(closeAtStart() >= 1);
    assert.equal(vault.getGrant('g-pending')?.state, 'expired');
    assert.equal(vault.getGrant('g-pending')?.endedBy, 'task');
  });
});
