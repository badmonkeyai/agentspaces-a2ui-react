// A person's conversations. The workspace draws a menu, the chat and the details,
// each closable and resizable, with drawers on a narrow page; the conversation list groups a person's threads by
// conversation, chooses one and starts a new one through the page's action, and keeps the choice for the tab; a scoped
// chat draws every row the host carried for the chosen conversation as the viewer's own.
const { React, mount, ui, click, key } = await import('./setup.mjs');
const { default: test } = await import('node:test');
const { default: assert } = await import('node:assert/strict');

const render = id => React.createElement('p', { 'data-surface': id }, 'surface ' + id);
const layout = { kind: 'workspace', menu: { page: 'menu', size: 240 }, chat: { page: 'chat' },
  details: { size: 380, areas: [{ page: 'plan', label: 'Plan', icon: 'list' }, { page: 'about', label: 'About', icon: 'help' }] }, kicker: 'Planner agent' };
const press = async (container, words) => {
  const b = [...container.querySelectorAll('button')].find(x => x.textContent.trim() === words);
  assert.ok(b, `a button "${words}" (${[...container.querySelectorAll('button')].map(x => x.textContent.trim()).join(' | ')})`);
  await click(b);
};

test('a workspace: the menu, the chat and the details with its areas, each in its landmark, every surface mounted', async () => {
  history.replaceState(null, '', '#page=about');
  localStorage.removeItem('layout/desk');
  const { container, unmount } = await mount(React.createElement(ui.Pages, { surfaces: ['menu', 'chat', 'plan', 'about', 'extra'], render, layout, title: 'Trip planner', lede: 'Plans trips.', persist: 'desk' }));
  assert.equal(container.querySelector('.as-workspace-name').textContent, 'Trip planner');
  assert.equal(container.querySelector('aside[aria-label="Menu"] [data-surface]').dataset.surface, 'menu');
  assert.equal(container.querySelector('section[aria-label="Chat"] [data-surface]').dataset.surface, 'chat');
  const tabs = [...container.querySelectorAll('aside[aria-label="Details"] [role="tab"]')];
  assert.deepEqual(tabs.map(t => t.textContent), ['Plan', 'About']);
  assert.equal(container.querySelector('[role="tabpanel"]:not([hidden])').dataset.page, 'about', 'the fragment chose the area');
  assert.ok(container.querySelector('[data-surface="plan"]'), 'a hidden area stays mounted');
  assert.ok(container.querySelector('[data-surface="extra"]'), 'a surface the layout does not name stays below the details');
  await key(tabs[1], 'ArrowRight');
  assert.equal(location.hash, '#page=plan', 'the arrows move between the areas');
  const body = container.querySelector('.as-workspace');
  assert.equal(body.style.getPropertyValue('--as-ws-menu'), '240px', 'the design\'s width');
  assert.equal(body.style.getPropertyValue('--as-ws-details'), '380px');
  await unmount();
});

test('the menu and the details close from the bar, resize by keyboard, and the browser keeps both', async () => {
  localStorage.removeItem('layout/desk2');
  const first = await mount(React.createElement(ui.Pages, { surfaces: ['menu', 'chat', 'plan', 'about'], render, layout, title: 'T', persist: 'desk2' }));
  await press(first.container, 'Hide details');
  assert.equal(first.container.querySelector('aside[aria-label="Details"]').hidden, true);
  assert.equal(first.container.querySelector('.as-workspace').style.getPropertyValue('--as-ws-details'), '0px');
  const divider = first.container.querySelector('[role="separator"][aria-label="Resize the menu"]');
  assert.equal(divider.getAttribute('aria-valuenow'), '240');
  await key(divider, 'ArrowRight');
  assert.equal(first.container.querySelector('[role="separator"][aria-label="Resize the menu"]').getAttribute('aria-valuenow'), '256');
  await key(first.container.querySelector('[role="separator"][aria-label="Resize the menu"]'), 'End');
  assert.equal(first.container.querySelector('.as-workspace').style.getPropertyValue('--as-ws-menu'), String(ui.WORKSPACE_WIDTHS.menu[2]) + 'px');
  await first.unmount();
  assert.deepEqual(JSON.parse(localStorage.getItem('layout/desk2')), { detailsClosed: true, menu: 256, ...{ menu: 420 } });
  const again = await mount(React.createElement(ui.Pages, { surfaces: ['menu', 'chat', 'plan', 'about'], render, layout, title: 'T', persist: 'desk2' }));
  assert.equal(again.container.querySelector('aside[aria-label="Details"]').hidden, true, 'still closed after a reload');
  assert.equal(again.container.querySelector('.as-workspace').style.getPropertyValue('--as-ws-menu'), '420px');
  await press(again.container, 'Details');
  assert.equal(again.container.querySelector('aside[aria-label="Details"]').hidden, false);
  await again.unmount();
  assert.equal(ui.workspaceWidth('menu', 10), ui.WORKSPACE_WIDTHS.menu[1], 'a width under the least');
  assert.equal(ui.workspaceWidth('details', 'wide'), ui.WORKSPACE_WIDTHS.details[0], 'no width: the default');
});

test('a workspace without a menu draws the chat and the details alone', async () => {
  const { container, unmount } = await mount(React.createElement(ui.Pages, { surfaces: ['chat', 'about'], render,
    layout: { kind: 'workspace', chat: { page: 'chat' }, details: { areas: [{ page: 'about', label: 'About' }] } } }));
  assert.equal(container.querySelector('aside[aria-label="Menu"]'), null);
  assert.equal(container.querySelector('[role="tab"]'), null, 'one area: no tabs');
  assert.ok(container.querySelector('aside[aria-label="Details"] [data-surface="about"]'));
  await unmount();
});

/** A surface with one component over its data model; the actions it dispatches. */
async function surface(component, value) {
  const actions = [];
  let set;
  const base = [
    { version: '1.0', createSurface: { surfaceId: 'menu', catalogId: 'agentspaces-widgets' } },
    { version: '1.0', updateComponents: { surfaceId: 'menu', components: [{ id: 'root', component: 'Column', children: [component.id] }, component] } },
  ];
  const withData = v => v === undefined ? base : [...base, { version: '1.0', updateDataModel: { surfaceId: 'menu', path: '/', value: v } }];
  function Host() { const [env, setEnv] = React.useState(withData(value)); set = setEnv; return React.createElement(ui.Surfaces, { envelopes: env, onAction: a => actions.push(a) }); }
  const m = await mount(React.createElement(Host));
  const push = async v => { await React.act(async () => { set(withData(v)); }); };
  return { ...m, actions, push };
}

const P = 'agent-x:p:0123456789abcdef:';
const today = new Date(); today.setHours(9, 0, 0, 0);
const at = (h, d = 0) => new Date(today.getTime() + h * 3600e3 - d * 86400e3).toISOString();
const threads = [
  { id: 'm-1', key: P + 'c-old', from: { kind: 'person', name: 'ana' }, text: 'What did we spend in Q3?', at: at(0, 3) },
  { id: 'm-1r', key: P + 'c-old', from: { kind: 'agent', name: 'helper' }, text: 'About 4.2 million.', at: at(0.1, 3) },
  { id: 'm-2', key: P + 'c-new', from: { kind: 'person', name: 'ana' }, text: 'Plan a trip to Lisbon for the whole team in March, with flights and a hotel near the office', at: at(1) },
  { id: 'm-3', key: P + 'c-new', from: { kind: 'person', name: 'ana' }, text: 'and a dinner', at: at(2) },
  { id: 'x-1', key: 'other-agent:p:0123456789abcdef:c-z', from: { kind: 'person', name: 'ana' }, text: 'another agent', at: at(3) },
];

test('the list groups a person\'s threads by conversation, newest first, titled by its first line, Today and Earlier', () => {
  const items = ui.conversations(threads, 'agent-x');
  assert.deepEqual(items.map(c => c.id), ['c-new', 'c-old'], 'another agent\'s thread is left out');
  assert.equal(items[0].title.length, 60, 'a long first line is cut');
  assert.ok(items[0].title.startsWith('Plan a trip to Lisbon'));
  assert.equal(items[1].title, 'What did we spend in Q3?', 'the first person line, never the agent\'s');
  assert.equal(items[1].lines, 2);
  assert.equal(ui.conversationOf('agent-x', 'agent-x'), 'main', 'the key\'s own room');
  assert.match(ui.newConversationId(), /^c-[0-9a-f]{8}$/);
});

test('the list chooses the newest conversation once its rows arrive, a press chooses another, New chat starts one, and the tab keeps the choice', async () => {
  sessionStorage.clear();
  const s = await surface({ id: 'chats', component: 'ConversationList', key: 'agent-x', reads: '/threads' }, undefined);
  assert.equal(s.actions.length, 0, 'nothing chosen before the rows arrive');
  await s.push({ threads });
  assert.deepEqual(s.actions.map(a => [a.name, a.context.conversation]), [['conversation.select', 'c-new']]);
  const nav = s.container.querySelector('nav[aria-label="Conversations"]');
  assert.deepEqual([...nav.querySelectorAll('.as-conversation-group-name')].map(g => g.textContent), ['Today', 'Earlier']);
  assert.equal(nav.querySelector('[aria-current="true"] .as-conversation-title-text').textContent.slice(0, 12), 'Plan a trip ');
  await press(s.container, 'What did we spend in Q3?' + nav.querySelectorAll('.as-conversation-when')[1].textContent);
  assert.deepEqual(s.actions.at(-1).context, { conversation: 'c-old' });
  await press(s.container, 'New chat');
  const fresh = s.actions.at(-1).context.conversation;
  assert.match(fresh, /^c-[0-9a-f]{8}$/);
  assert.equal(s.container.querySelector('[aria-current="true"]').textContent, 'New chat', 'a new conversation before its first line');
  await s.unmount();
  // the page opens again in the same tab: the choice is sent again
  const again = await surface({ id: 'chats', component: 'ConversationList', key: 'agent-x', reads: '/threads' }, { threads });
  assert.deepEqual(again.actions.map(a => a.context.conversation), [fresh]);
  await again.unmount();
});

test('the search box filters the titles, and an empty list says how to start', async () => {
  sessionStorage.clear();
  const s = await surface({ id: 'chats', component: 'ConversationList', key: 'agent-x', selectAction: 'pick' }, { threads });
  assert.equal(s.actions[0].name, 'pick', 'the design\'s action');
  const box = s.container.querySelector('input[type="search"]');
  await React.act(async () => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), 'value').set.call(box, 'lisbon'); box.dispatchEvent(new Event('input', { bubbles: true })); });
  assert.equal(s.container.querySelectorAll('.as-conversation-item').length, 1);
  await React.act(async () => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), 'value').set.call(box, 'nothing like it'); box.dispatchEvent(new Event('input', { bubbles: true })); });
  assert.match(s.container.textContent, /No conversation matches/);
  await s.unmount();
  sessionStorage.clear();
  const none = await surface({ id: 'chats', component: 'ConversationList', key: 'agent-x', search: false }, { threads: [] });
  assert.match(none.container.textContent, /No conversations yet/);
  assert.equal(none.container.querySelector('input[type="search"]'), null);
  assert.deepEqual(none.actions.map(a => a.context.conversation), ['main'], 'nothing yet: the first conversation');
  await none.unmount();
});

test('a registered mark names what waits in a conversation beside its title, and goes once a newer line follows', async () => {
  sessionStorage.clear();
  // a host's extra: the conversation waits when its newest line is the agent's question (ids starting ask-)
  const off = ui.registerConversationMark(rows => { const last = rows[rows.length - 1]; return last && last.from?.kind === 'agent' && String(last.id).startsWith('ask-') ? 'waits for you' : null; });
  try {
    const asking = [...threads, { id: 'ask-1', key: P + 'c-old', from: { kind: 'agent', name: 'helper' }, text: 'May I?', at: at(0.2, 3) }];
    const items = ui.conversations(asking, 'agent-x');
    assert.equal(items.find(c => c.id === 'c-old').mark, 'waits for you');
    assert.equal(items.find(c => c.id === 'c-new').mark, undefined, 'a conversation with nothing open has no mark');
    const s = await surface({ id: 'chats', component: 'ConversationList', key: 'agent-x' }, { threads: asking });
    const marked = [...s.container.querySelectorAll('.as-conversation-item')].filter(b => b.querySelector('.as-conversation-mark'));
    assert.equal(marked.length, 1);
    assert.match(marked[0].textContent, /What did we spend in Q3\?waits for you/);
    // the agent's later line (an answer, or the line saying the wait lapsed) is newest: nothing waits any more
    await s.unmount();
    const after = await surface({ id: 'chats', component: 'ConversationList', key: 'agent-x' },
      { threads: [...asking, { id: 'm-9', key: P + 'c-old', from: { kind: 'agent', name: 'helper' }, text: 'I did not run it.', inReplyTo: 'ask-1', at: at(0.3, 3) }] });
    assert.equal(after.container.querySelectorAll('.as-conversation-mark').length, 0);
    await after.unmount();
  } finally { off(); }
  assert.equal(ui.conversations([...threads, { id: 'ask-2', key: P + 'c-old', from: { kind: 'agent' }, at: at(0.2, 3) }], 'agent-x').find(c => c.id === 'c-old').mark, undefined, 'removed');
});

test('a mark gets when the list last opened the conversation: what came since marks it, opening it clears the mark, and the browser keeps the time', async () => {
  sessionStorage.clear();
  for (const k of Object.keys(localStorage)) if (k.startsWith('as-conversation-opened:')) localStorage.removeItem(k);
  const seenBy = [];
  // a host's extra: the conversation has news when the agent's newest later- line is newer than its opened time
  const off = ui.registerConversationMark((rows, seen) => {
    seenBy.push(seen);
    const news = rows.filter(r => String(r.id).startsWith('later-')).at(-1);
    return news && Date.parse(news.at) > (seen?.opened ?? 0) ? 'new' : null;
  });
  const oneArg = ui.registerConversationMark(rows => (rows.some(r => r.id === 'flag-1') ? 'flagged' : null));
  try {
    const later = [...threads, { id: 'later-1', key: P + 'c-old', from: { kind: 'agent', name: 'helper' }, text: 'The report is ready.', at: at(0.2, 3) }];
    assert.equal(ui.conversations(later, 'agent-x').find(c => c.id === 'c-old').mark, 'new', 'never opened: marked');
    assert.equal(ui.conversations(later, 'agent-x', { 'c-old': Date.parse(at(0.3, 3)) }).find(c => c.id === 'c-old').mark, undefined, 'opened after it: no mark');
    assert.ok(seenBy.some(s => s.opened === Date.parse(at(0.3, 3))), 'the mark got the opened time');
    assert.equal(ui.conversations([...threads, { id: 'flag-1', key: P + 'c-new', from: { kind: 'agent' }, at: at(3) }], 'agent-x').find(c => c.id === 'c-new').mark, 'flagged', 'a one-argument mark still names');
    const marks = container => [...container.querySelectorAll('.as-conversation-item')].filter(b => b.querySelector('.as-conversation-mark')).map(b => b.textContent);
    const s = await surface({ id: 'chats', component: 'ConversationList', key: 'agent-x' }, { threads: later });
    assert.equal(s.actions.at(-1).context.conversation, 'c-new', 'the newest is open');
    assert.deepEqual(marks(s.container).map(t => /What did we spend/.test(t) && /new/.test(t)), [true], 'the other conversation is marked');
    const old = () => [...s.container.querySelectorAll('.as-conversation-item')].find(b => /What did we spend/.test(b.textContent));
    await click(old());
    assert.deepEqual(marks(s.container), [], 'opening it clears the mark');
    await press(s.container, 'New chat');
    assert.deepEqual(marks(s.container), [], 'left for another: it stays seen');
    const kept = JSON.parse(localStorage.getItem('as-conversation-opened:menu/chats:agent-x'));
    assert.equal(typeof kept['c-old'], 'number', 'the browser keeps when it was opened');
    await s.unmount();
    const again = await surface({ id: 'chats', component: 'ConversationList', key: 'agent-x' }, { threads: later });
    assert.deepEqual(marks(again.container), [], 'after a reload the opened time still holds');
    await again.unmount();
    // a newer line came in a conversation that is not open: marked again
    const news = await surface({ id: 'chats', component: 'ConversationList', key: 'agent-x' },
      { threads: [...later, { id: 'later-2', key: P + 'c-old', from: { kind: 'agent', name: 'helper' }, text: 'Another one.', at: new Date(Date.now() + 3600e3).toISOString() }] });
    assert.equal(marks(news.container).length, 1, 'news since it was opened marks it again');
    await news.unmount();
  } finally { off(); oneArg(); }
});

test('a scoped chat draws every row of the chosen conversation as the viewer\'s own', () => {
  const rows = [{ key: P + 'c-1', text: 'mine' }, { key: 'agent-x', text: 'room' }, { key: 'elsewhere', text: 'no' }];
  assert.deepEqual(ui.scopedThread(rows, 'agent-x').map(r => r.text), ['mine', 'room']);
  assert.equal(ui.scopedThread(rows, '').length, 3);
});

test('an answer\'s Details writes the line it answers to the page path, and a second press clears it', async () => {
  ui.resetPageState();
  const rows = [
    { id: 'q-1', key: P + 'c-1', from: { kind: 'person', name: 'ana' }, text: 'Which crews are free?', at: at(0) },
    { id: 'a-1', key: P + 'c-1', from: { kind: 'agent', name: 'helper' }, text: 'Two crews.', inReplyTo: 'q-1', at: at(0.1) },
  ];
  const s = await surface({ id: 'chat', component: 'Chat', key: 'agent-x', scoped: true, select: '/_page/answer' }, { conversations: rows });
  const details = [...s.container.querySelectorAll('button')].find(b => b.textContent.trim() === 'Details');
  assert.ok(details, 'an answer has its Details');
  assert.equal(details.getAttribute('aria-pressed'), 'false');
  await click(details);
  assert.equal(ui.pageGet('/_page/answer'), 'q-1', 'the line the answer answers');
  assert.equal([...s.container.querySelectorAll('button')].find(b => b.textContent.trim() === 'Details').getAttribute('aria-pressed'), 'true');
  await click([...s.container.querySelectorAll('button')].find(b => b.textContent.trim() === 'Details'));
  assert.equal(ui.pageGet('/_page/answer'), null, 'the newest again');
  assert.equal(s.container.querySelectorAll('.line.person .meta b')[0].textContent, 'you', 'a scoped chat\'s person lines are the viewer\'s');
  await s.unmount();
});
