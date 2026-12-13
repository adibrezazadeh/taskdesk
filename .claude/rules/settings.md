---
paths:
  - "server/settings.ts"
  - "server/setaside.ts"
  - "server/badshape.test.ts"
---

`server/settings.ts`: the person's name, whether they saw the tour, keep awake (`~/.taskdesk/settings.json`).

A data file that does not read (cut off, a hand edit, a disk error, the wrong shape) is never saved over: `setAside` in `server/setaside.ts` moves it to `<file>.broken-<time>` and logs it (a parse error by its kind only, never the content), and the module starts empty. Only a missing file is a first start. The one way for every data file (settings, providers, vault, tasks, accounts, places, webhooks, push and web push lists, retro, migrations, site logins, connseal, WhatsApp config, mesh shares; the Mac guard starts ON after one). Tests `server/setaside.test.ts`.

A `settings.json` that parses but is not an object (`null`, a list, a string, a number) reads as a first start: the name is guessed and the file is left where it is. An object whose `name` is not a string keeps the other fields and falls back to the person's name, or a guess. A `vault.json` that parses with a grant, a call or an account that is not an object skips that entry and keeps the rest; `accounts` that is a list is read as none, so a new account saves as an object. Test `server/badshape.test.ts`.
