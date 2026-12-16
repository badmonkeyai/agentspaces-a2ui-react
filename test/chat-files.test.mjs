// A chat's files: a reply that cites chat:<name>
// draws a file card with Open, Download and Copy; Open draws Markdown with HTML off and only http, https and mailto links,
// CSV as a table and JSON formatted; a file the page cannot read says "This file is not available now" with Try again;
// the Files panel lists the person's files newest first, with Delete.
const { React, mount, ui, click } = await import('./setup.mjs');
const { default: test } = await import('node:test');
const { default: assert } = await import('node:assert/strict');

const press = async (root, words) => {
  const b = [...root.querySelectorAll('button')].find(x => x.textContent.trim() === words);
  assert.ok(b, `a button "${words}" (${[...root.querySelectorAll('button')].map(x => x.textContent.trim()).join(' | ')})`);
  await click(b);
};
const settle = async () => { await React.act(async () => { await new Promise(r => setTimeout(r, 0)); }); };

const files = {
  'onboarding-checklist.md': '# Onboarding\n\n- [ ] laptop\n\n<script>window.ran = true</script>\n\n[bad](javascript:alert(1)) [good](https://example.com)',
  'team.csv': 'name,role\r\nana,"lead, ops"\r\n\'=SUM(A1),x\r\n',
  'plan.json': '{"steps":[1,2]}',
};

function draw(source, rows) {
  ui.fileSources.set('wb', source);
  const envelopes = [
    { version: '1.0', createSurface: { surfaceId: 'wb', catalogId: 'agentspaces-widgets' } },
    { version: '1.0', updateComponents: { surfaceId: 'wb', components: [{ id: 'root', component: 'Chat', agent: 'my-assistant', key: 'main', scoped: true }] } },
    { version: '1.0', updateDataModel: { surfaceId: 'wb', path: '/', value: { conversations: rows } } },
  ];
  return mount(React.createElement(ui.Surfaces, { envelopes, onAction: () => {} }));
}

const rows = [
  { id: 'm-1', key: 'main', from: { kind: 'person', name: 'alice' }, text: 'Make me a markdown checklist for onboarding', at: '2026-12-15T10:00:00Z' },
  { id: 'r-1', key: 'main', from: { kind: 'agent', name: 'my-assistant' }, text: 'Saved onboarding-checklist.md.', inReplyTo: 'm-1', at: '2026-12-15T10:00:06Z',
    format: 'text/markdown', cites: [{ file: 'chat:onboarding-checklist.md', path: 'chat/onboarding-checklist.md', name: 'onboarding-checklist.md' }, { file: 'f-q3', name: 'q3.csv' }] },
];

test('a reply that saved a file draws its card; Open draws it safely; Download and Copy take its text', async () => {
  const asked = [];
  const source = { url: () => '', text: async f => { asked.push(f.id); return files[f.name]; } };
  let copied = '';
  Object.defineProperty(globalThis.navigator, 'clipboard', { value: { writeText: async t => { copied = t; } }, configurable: true });
  const made = [];
  const createObjectURL = URL.createObjectURL;
  URL.createObjectURL = blob => { made.push(blob); return 'blob:x'; };
  URL.revokeObjectURL = () => {};
  const { container, unmount } = await draw(source, rows);
  try {
    const card = container.querySelector('.as-chat-file');
    assert.ok(card, 'the cite draws as a file card');
    assert.equal(card.getAttribute('aria-label'), 'File: onboarding-checklist.md');
    assert.match(card.textContent, /onboarding-checklist\.md.*Markdown/);
    assert.match(container.querySelector('.as-chat-chips').textContent, /q3\.csv/, 'a shared file stays a source chip');
    assert.ok(!container.querySelector('.as-chat-chips').textContent.includes('onboarding'), 'the chat file is not also a chip');
    await press(card, 'Open');
    await settle();
    assert.deepEqual(asked, ['chat:onboarding-checklist.md'], 'read through the page with its chat id');
    const body = card.querySelector('.as-chat-file-body');
    assert.equal(body.querySelector('h1').textContent, 'Onboarding');
    assert.equal(body.querySelector('script'), null, 'HTML in a file never runs');
    assert.equal(globalThis.window.ran, undefined);
    assert.deepEqual([...body.querySelectorAll('a')].map(a => a.getAttribute('href')), ['https://example.com'], 'only an http, https or mailto link is a link');
    await press(card, 'Copy');
    await settle();
    assert.equal(copied, files['onboarding-checklist.md']);
    await press(card, 'Download');
    await settle();
    assert.equal(made.length, 1, 'the file goes to the person as a download');
    assert.match(made[0].type, /^text\/markdown/);
    assert.equal(asked.length, 1, 'the text is read once');
  } finally {
    URL.createObjectURL = createObjectURL;
    await unmount();
    ui.fileSources.delete('wb');
  }
});

test('a file the page cannot read says so in words, and Try again reads it', async () => {
  let fail = true;
  const source = { url: () => '', text: async f => { if (fail) throw new Error('503'); return files[f.name]; } };
  const { container, unmount } = await draw(source, rows);
  try {
    const card = container.querySelector('.as-chat-file');
    await press(card, 'Open');
    await settle();
    assert.match(card.textContent, /This file is not available now/);
    assert.ok(container.querySelector('form.send input'), 'the chat goes on');
    fail = false;
    await press(card, 'Try again');
    await settle();
    assert.equal(card.querySelector('.as-chat-file-body h1').textContent, 'Onboarding');
  } finally {
    await unmount();
    ui.fileSources.delete('wb');
  }
});

test('the Files panel lists the person\'s files newest first, opens CSV as a table and JSON formatted, and deletes', async () => {
  const kept = [{ name: 'plan.json', type: 'json', bytes: 15, saved: '2026-12-15T10:02:00Z' }, { name: 'team.csv', type: 'csv', bytes: 2048, saved: '2026-12-15T10:01:00Z' }];
  const removed = [];
  const source = {
    url: () => '', text: async f => files[f.name],
    chatFiles: async () => kept.filter(f => !removed.includes(f.name)),
    removeChatFile: async name => { removed.push(name); return true; },
  };
  const { container, unmount } = await draw(source, rows.slice(0, 1));
  try {
    await settle();
    await press(container, 'Files');
    await settle();
    const panel = container.querySelector('[aria-label="Your files"]');
    assert.ok(panel, 'the Files panel opens');
    assert.deepEqual([...panel.querySelectorAll('.as-chat-file-name')].map(n => n.textContent), ['plan.json', 'team.csv']);
    assert.match(panel.textContent, /CSV · 2\.0 KB/);
    const csv = panel.querySelector('[data-file="team.csv"]');
    await press(csv, 'Open');
    await settle();
    assert.deepEqual([...csv.querySelectorAll('th')].map(t => t.textContent), ['name', 'role']);
    assert.deepEqual([...csv.querySelectorAll('tbody tr')].map(r => [...r.querySelectorAll('td')].map(t => t.textContent)), [['ana', 'lead, ops'], ["'=SUM(A1)", 'x']]);
    const json = panel.querySelector('[data-file="plan.json"]');
    await press(json, 'Open');
    await settle();
    assert.equal(json.querySelector('pre').textContent, '{\n  "steps": [\n    1,\n    2\n  ]\n}');
    await press(json, 'Delete');
    await settle();
    assert.deepEqual(removed, ['plan.json']);
    assert.deepEqual([...panel.querySelectorAll('.as-chat-file-name')].map(n => n.textContent), ['team.csv']);
  } finally {
    await unmount();
    ui.fileSources.delete('wb');
  }
});

test('a page that keeps no chat files shows no Files button', async () => {
  const { container, unmount } = await draw({ url: () => '' }, rows.slice(0, 1));
  try {
    await settle();
    assert.ok(![...container.querySelectorAll('button')].some(b => b.textContent.trim() === 'Files'));
  } finally {
    await unmount();
    ui.fileSources.delete('wb');
  }
});
