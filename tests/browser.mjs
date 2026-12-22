// Real-browser check. Usage: node tests/browser.mjs <form|page>   (build first with: npx wxt build --mode e2e)
import http from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const part = process.argv[2];
// Uses the installed Chrome with a temporary blank profile, never your own.
const exe = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const ext = path.resolve('dist/chrome-mv3-e2e');
mkdirSync('tests/shots', { recursive: true });

const html = (b) => `<!doctype html><meta charset=utf-8><title>Test page</title><body>${b}`;
const PAGES = {
  '/form': html(`<h1>Internship application</h1><form>
    <label>Full Name * <input id=name></label><label>Email <input id=email type=email></label>
    <label for=ph>WhatsApp number</label><input id=ph><label>College <input id=college></label>
    <label>Date of birth <input id=dob type=date></label>
    <label>Gender <select id=gender><option value="">Choose</option><option>Male</option><option>Female</option></select></label>
    <fieldset><legend>Year of study</legend><label><input type=radio name=yr value=1>1st</label><label><input type=radio name=yr value=2>2nd year</label></fieldset>
    <div role=listitem><div role=heading>City *</div><div><input type=text id=gcity aria-labelledby="zz"></div></div>
    <div role=listitem><div role=heading>Gender</div><div role=radiogroup><div role=radio aria-label=Male aria-checked=false onclick="this.ariaChecked='true'">o</div><div id=gf role=radio aria-label=Female aria-checked=false onclick="this.ariaChecked='true'">o</div></div></div>
    <label>Why do you want to join us? <textarea id=why></textarea></label>
    <label>Designation <input id=role></label><label>Father's name <input id=father></label><label>Password <input id=pw type=password></label><label>Aadhaar number <input id=aad></label>
    <div style="position:absolute;left:-9999px"><label>Phone <input id=trap1></label></div><div style="opacity:0"><label>Address <input id=trap2></label></div>
    </form><iframe src="http://jobs.example.com:PORT/frame" width=400 height=80></iframe>
    <script>window.inputs=0;document.getElementById('name').addEventListener('input',()=>inputs++)</script>`),
  '/survey': html(`<div role=listitem><div role=heading><span>What is your role at DTU?</span><span> *</span></div><div role=radiogroup id=who><div role=radio data-value="Undergraduate Student SECOND Year (eg.B.Tech. 2nd Year)" aria-label="Undergraduate Student SECOND Year (eg.B.Tech. 2nd Year)" aria-checked=false onclick="this.ariaChecked='true'">o Undergraduate Student SECOND Year (eg.B.Tech. 2nd Year)</div><div role=radio data-value="Undergraduate Student THIRD Year (eg.B.Tech. 3rd Year)" aria-label="Undergraduate Student THIRD Year (eg.B.Tech. 3rd Year)" aria-checked=false onclick="this.ariaChecked='true'">o Undergraduate Student THIRD Year (eg.B.Tech. 3rd Year)</div><div role=radio data-value="Faculty" aria-label="Faculty" aria-checked=false onclick="this.ariaChecked='true'">o Faculty</div></div></div><div role=listitem><div role=heading><span>Enter Your Roll No. (if student/scholar)<br>If faculty/staff/etc.- write NA</span><span> *</span></div><input type=text id=roll></div><div role=listitem><div role=heading><span>Since when are you associated with DTU?<br>e.g. since Jan. 2024</span><span> *</span></div><input type=text id=since></div>`),
  '/frame': html('<label>LinkedIn <input id=li></label>'),
  '/article': html(`<article><h1>Scholarship notice</h1><p>Last date to apply: 15 January ${new Date().getFullYear() + 1}. The scholarship supports engineering students across the country who need help with fees.</p>${'<p>The committee reviews every scholarship application carefully and publishes the list of selected students online.</p>'.repeat(20)}</article>`),
  '/plain': html('<p>Hello there, nothing to do.</p><textarea id=t></textarea><div id=ce contenteditable>x</div>'),
};
const server = http.createServer((q, r) => { const p = PAGES[q.url.split('?')[0]]; r.writeHead(p ? 200 : 404, { 'content-type': 'text/html' }); r.end((p ?? '').replaceAll('PORT', server.address().port)); });
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const url = (p, host = 'site.example.com') => `http://${host}:${server.address().port}${p}`;

const browser = await puppeteer.launch({ executablePath: exe, headless: !process.env.SHOW, pipe: true, enableExtensions: [ext], args: ['--host-resolver-rules=MAP *.example.com 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--window-size=1200,800'] });
let bad = 0;
const check = (name, ok, extra = '') => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` ${JSON.stringify(extra)}`}`); };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const until = async (fn, ms = 6000) => { const end = Date.now() + ms; for (;;) { const v = await Promise.resolve().then(fn).catch(() => null); if (v || Date.now() > end) return v; await sleep(80); } };
const sw = await (await browser.waitForTarget((t) => t.type() === 'service_worker')).worker();
// Record notifications instead of showing them, so a test never pops up on the real desktop.
const muteNotifications = () => sw.evaluate(() => { globalThis.shown = []; chrome.notifications.create = async (id, o) => { shown.push(o); return id; }; });
await muteNotifications();
const panelTarget = () => browser.targets().find((t) => t.url().endsWith('/sidepanel.html'));
const panel = async () => { const t = await until(panelTarget); const p = await t?.asPage(); p?.on('pageerror', (e) => check('no panel errors', false, e.message)); return p; };
const btn = '>>> .main', hint = '>>> .go', fillBtn = '>>> .fill';
const text = (p) => p.evaluate(() => document.body.innerText);
const click = (p, label) => p.evaluate((l) => { const b = [...document.querySelectorAll('button')].find((x) => x.innerText.trim().startsWith(l)); if (!b) throw new Error('no button ' + l); b.click(); }, label);
const open = async (u) => { const p = await browser.newPage(); p.on('pageerror', (e) => check('no page errors', false, e.message)); await p.goto(u); return p; };

try {
  if (part === 'form') {
    await sw.evaluate(() => chrome.storage.local.set({ profile: { fullName: 'Asha Rao', email: 'asha@example.com', phone: '9999900000', college: 'Test College', dob: '2005-03-09', gender: 'Female', year: '2nd year', city: 'Delhi', rollNo: '24/X/1', role: 'Founder & CEO', roleDev: 'Full-Stack Developer', linkedin: 'https://linkedin.com/in/asha', address: '1 Road' }, answers: [] }));
    const p = await open(url('/form'));
    const h = await p.waitForSelector(fillBtn, { timeout: 12000 });
    const t = await h.evaluate((e) => e.textContent);
    check('form hint counts known fields', t === 'Fill 10 fields', t);
    await sleep(300);
    await p.screenshot({ path: 'tests/shots/hint.png' });
    await (await p.$('>>> .more')).click();
    const s = await panel();
    check('Edit opens the panel on Form', await until(async () => (await text(s)).includes('Ready to fill')), await text(s));
    const seen = await text(s);
    check('iframe owner is shown', seen.includes('belongs to jobs.example.com'));
    check('hidden and secret fields are not listed', !/Aadhaar|Password|1 Road/.test(seen), seen);
    await s.screenshot({ path: 'tests/shots/form.png' });
    const shownRole = () => s.$eval('input[aria-label="Designation"]', (e) => e.value);
    check('founder title by default', (await shownRole()) === 'Founder & CEO');
    await s.select('select[aria-label="Answer as"]', 'developer');
    check('developer mode changes the title', await until(async () => (await shownRole()) === 'Full-Stack Developer'));
    await p.type('#why', 'Because I like maps');
    await s.evaluate(() => { const i = document.querySelector('input[aria-label="College"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'Edited College'); i.dispatchEvent(new Event('input', { bubbles: true })); });
    await click(s, 'Fill 11 fields');
    check('reports what was filled', await until(async () => (await text(s)).includes('Filled 11 of 11')), (await text(s)).slice(0, 300));
    const v = await p.evaluate(() => ({ ...Object.fromEntries([...document.querySelectorAll('input[id],select,textarea')].map((e) => [e.id, e.value])), yr: document.querySelector('[name=yr]:checked')?.value, gf: document.getElementById('gf').ariaChecked, inputs }));
    check('values are right', v.name === 'Asha Rao' && v.email === 'asha@example.com' && v.ph === '9999900000' && v.college === 'Edited College' && v.dob === '2005-03-09' && v.gender === 'Female' && v.yr === '2' && v.gcity === 'Delhi' && v.gf === 'true' && v.role === 'Full-Stack Developer', v);
    check('page noticed the typing', v.inputs > 0);
    check('traps, passwords and IDs stay empty', !v.trap1 && !v.trap2 && !v.pw && !v.aad && !v.father, v);
    const fr = p.frames().find((f) => f.url().includes('/frame'));
    check('iframe field filled', (await fr.$eval('#li', (e) => e.value)).includes('asha'));
    check('typed answer offered', await until(async () => (await text(s)).includes('New answers you typed')));
    await click(s, 'Remember these');
    check('answer remembered', (await until(async () => { const a = (await sw.evaluate(() => chrome.storage.local.get('answers'))).answers; return a.length && a; }))?.[0]?.a === 'Because I like maps');
    await click(s, 'My info');
    await sleep(200);
    await s.screenshot({ path: 'tests/shots/me.png' });
    await p.goto(url('/survey'));
    await click(s, 'Form');
    check('survey: matched and unmatched questions', await until(async () => /Ready to fill[\s\S]*Needs your answer[\s\S]*Since when are you associated with DTU\?\s*Fill 2 fields/.test(await text(s))), await text(s));
    await s.type('.ask input', 'Aug 2024');
    await s.screenshot({ path: 'tests/shots/survey.png' });
    await click(s, 'Fill 3 fields');
    check('survey: all three filled', await until(() => p.evaluate(() => document.getElementById('roll').value === '24/X/1' && document.getElementById('since').value === 'Aug 2024' && document.querySelectorAll('#who [aria-checked=true]').length === 1 && document.querySelector('#who [aria-checked=true]').ariaLabel.includes('SECOND'))));
    check('survey: typed answer can be remembered', await until(async () => (await text(s)).includes('Remember these')));
    await click(s, 'Remember these');
    await until(async () => (await text(s)).includes('for next time'));
    await click(s, 'My info');
    writeFileSync('tests/shots/backup.json', JSON.stringify({ profile: { company: 'Loaded Co' }, answers: [], snippets: [{ trigger: 'hi', text: 'Hello' }] }));
    await (await s.$('input[type=file]')).uploadFile('tests/shots/backup.json');
    check('info file loads and keeps the rest', await until(() => sw.evaluate(async () => { const d = await chrome.storage.local.get(); return d.profile.company === 'Loaded Co' && d.profile.fullName === 'Asha Rao' && d.snippets?.[0]?.trigger === 'hi' && d.answers.length === 2; })));
    await p.goto(url('/survey?card'));
    await p.waitForSelector(fillBtn, { timeout: 12000 });
    await sleep(300);
    await p.screenshot({ path: 'tests/shots/card.png' });
    check('card shrinks when left alone', await until(async () => !(await p.$(fillBtn)) && (await p.$(hint)), 14000));
    await (await p.$(hint)).click();
    await (await p.waitForSelector(fillBtn)).click();
    const got = () => p.evaluate(() => [document.getElementById('roll').value, document.getElementById('since').value, document.querySelector('#who [aria-checked=true]')?.ariaLabel ?? '']);
    check('one click fills from the card', await until(async () => { const [r, n, w] = await got(); return r === '24/X/1' && n === 'Aug 2024' && w.includes('SECOND'); }), await got());
    check('card confirms', await until(() => p.$eval('>>> .card', (e) => e.textContent.includes('Filled 3 fields'))));
    await p.goto(url('/survey?typed'));
    await p.waitForSelector(fillBtn, { timeout: 12000 });
    await p.type('#roll', 'MINE');
    await (await p.$(fillBtn)).click();
    await sleep(300);
    check('card never overwrites what you typed', (await got())[0] === 'MINE', await got());
    const leak = await p.evaluate(() => typeof chrome?.storage);
    check('page itself has no storage access', leak === 'undefined', leak);
  } else {
    await sw.evaluate(() => chrome.storage.local.set({ snippets: [{ trigger: 'bio', text: 'Hi, I am Asha' }] }));
    const p = await open(url('/plain'));
    await (await p.waitForSelector(btn)).click();
    let s = await panel();
    check('button opens the panel', !!s);
    await until(async () => (await text(s)).includes('Summarise'));
    await sleep(300);
    await (await p.$(btn)).click();
    check('button closes the panel', await until(() => !panelTarget()));
    await p.type('#t', 'Hello ;bio ok');
    check('snippet expands', await until(() => p.$eval('#t', (e) => e.value.includes('Hi, I am Asha'))), await p.$eval('#t', (e) => e.value));
    await p.click('#ce'); await p.keyboard.press('End'); await p.keyboard.type(' ;bio ');
    check('snippet expands in rich text', await until(() => p.$eval('#ce', (e) => e.textContent.includes('Hi, I am Asha'))), await p.$eval('#ce', (e) => e.textContent));
    const b = await (await p.$(btn)).boundingBox();
    await p.mouse.move(b.x + 20, b.y + 20); await p.mouse.down(); await p.mouse.move(300, 200, { steps: 4 }); await p.mouse.up();
    check('button can be dragged', await until(async () => (await (await p.$(btn)).boundingBox()).x < 60));
    await sleep(400);
    check('dragging does not open the panel', !panelTarget());

    const bank = await open(url('/plain', 'netbanking.example.com'));
    await sleep(700);
    check('no button on bank sites', !(await bank.$(btn)));
    await bank.close();

    const a = await open(url('/article'));
    let h = await a.waitForSelector(hint, { timeout: 12000 });
    const t = await h.evaluate((e) => e.textContent);
    check('deadline hint', /^Deadline .*15 Jan 20\d\d\. Add to calendar\?$/.test(t), t);
    await h.click();
    s = await panel();
    check('dates tab lists it', await until(async () => /15 Jan[\s\S]*Remind me/.test(await text(s))), await text(s));
    await click(s, 'Remind me');
    check('reminder saved', await until(async () => (await sw.evaluate(() => chrome.storage.local.get('reminders'))).reminders?.length === 1));
    await s.screenshot({ path: 'tests/shots/dates.png' });
    await click(s, 'Later');
    await s.waitForSelector('input[placeholder^="Apply"]');
    await s.type('input[placeholder^="Apply"]', 'Ask for a letter first');
    await s.select('form:not(.bar) select', await s.$$eval('form:not(.bar) option', (o) => o.find((x) => x.text.startsWith('Tomorrow')).value));
    await click(s, 'Save for later');
    check('page saved with note and reminder', await until(async () => /Already saved: Ask for a letter first[\s\S]*site\.example\.com[\s\S]*Reminder .*9:00/.test(await text(s))), await text(s));
    await s.screenshot({ path: 'tests/shots/later.png' });
    await sw.evaluate(async () => { const { later } = await chrome.storage.local.get('later'); chrome.alarms.create('r:' + later[0].id, { when: Date.now() + 500 }); });
    check('saved page reminder fires', await until(() => sw.evaluate(async () => { const { later } = await chrome.storage.local.get('later'); const s = await chrome.storage.session.get(); return shown.some((n) => n.message.includes('Ask for a letter')) && s['open:' + later[0].id]?.includes('/article'); }), 8000));
    await click(s, 'Done');
    check('Done removes it', await until(async () => (await text(s)).includes('Nothing saved yet')));
    await click(s, 'Page'); await click(s, 'Summarise');
    check('summary works without AI', await until(async () => (await text(s)).includes('picked without AI')), await text(s));
    await s.evaluate(() => { globalThis.LanguageModel = { availability: async () => 'available', create: async () => ({ destroy() {}, prompt: async () => 'note', promptStreaming: () => new ReadableStream({ start(c) { c.enqueue('* **One** '); c.enqueue('point'); c.close(); } }) }) }; });
    await click(s, 'Summarise');
    check('AI path streams and cleans text', await until(async () => (await text(s)).includes('- One point') && (await text(s)).includes('can make mistakes')), await text(s));
    await s.screenshot({ path: 'tests/shots/page.png' });
    await s.type('.bar input', '4500 + 18%');
    check('calculator answers live', await until(async () => (await text(s)).replace(/,/g, '').includes('5310')));
    await s.$eval('.bar input', (e) => e.select()); await s.type('.bar input', 'remind me to stretch in 2 seconds'); await s.keyboard.press('Enter');
    check('reminder pops up', await until(() => sw.evaluate(async () => globalThis.shown?.some((n) => n.message === 'stretch')), 15000));
    await s.keyboard.press('Escape');
    check('Esc closes the panel', await until(() => !panelTarget()));

    for (let i = 0; i < 2; i++) { await a.goto(url(`/article?${i}`)); await a.bringToFront(); await a.waitForSelector(hint, { timeout: 12000 }); await (await a.$('>>> .x')).click(); await sleep(150); }
    await a.goto(url('/article?again')); await sleep(8500);
    check('stays quiet after two dismissals', !(await a.$(hint)));

    const id = sw.url().split('/')[2];
    const pop = await open(`chrome-extension://${id}/popup.html`);
    await pop.waitForSelector('input[role=switch]');
    await pop.screenshot({ path: 'tests/shots/popup.png', clip: { x: 0, y: 0, width: 270, height: 230 } });
    await pop.click('input[role=switch]');
    check('switch hides the button everywhere', await until(async () => !(await a.$(btn)) && !(await p.$(btn))));
    await pop.click('input[role=switch]');
    check('switch brings it back', await until(() => a.$(btn)));
  }
} catch (e) { check('finished', false, String(e.stack).slice(0, 500)); }
await browser.close(); server.close();
console.log(bad ? `${bad} FAILED` : 'ALL PASSED');
process.exit(bad ? 1 : 0);
