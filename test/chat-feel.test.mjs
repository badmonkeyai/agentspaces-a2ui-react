// The chat's feel (the owner's direction of 2026-12-16: "a snappy feel ... no jerkiness to the screen, or delay between
// click and updating the message in the sent window"): a press of Send draws the person's bubble before the feed answers,
// keeps the box's focus and leaves Send disabled only while the box is empty; thinking and the agent's progress show in a
// bubble on the agent's side where the answer then appears; a failed line says why in words; the log follows new lines
// at its end and stays put, with New messages, when the person scrolled up; reduced motion gets no smooth scroll; a
// growing answer keeps the elements of its earlier blocks. Timings are measurements with their goal, never deadlines
// (the owner's timing rule): happy-dom is several times slower than a browser; tools/chat-probe.mjs measures Chrome.
process.env.TZ = 'America/New_York';
const { React, mount, ui, click } = await import('./setup.mjs');
const { default: test } = await import('node:test');
const { default: assert } = await import('node:assert/strict');

const SA = '5ec7e7'.repeat(8);
localStorage.setItem('agentspaces-chat-secret', SA);

async function page(initial, chat = {}) {
  let set;
  const actions = [];
  const base = [
    { version: '1.0', createSurface: { surfaceId: 'cf', catalogId: 'agentspaces-widgets' } },
    { version: '1.0', updateComponents: { surfaceId: 'cf', components: [{ id: 'root', component: 'Chat', agent: 'helper', key: 'main', controls: ['copy', 'retry', 'stop'], ...chat }] } },
    { version: '1.0', updateDataModel: { surfaceId: 'cf', path: '/', value: initial } },
  ];
  function Host() { const [env, setEnv] = React.useState(base); set = setEnv; return React.createElement(ui.Surfaces, { envelopes: env, onAction: a => actions.push(a) }); }
  const m = await mount(React.createElement(Host));
  const push = async value => { await React.act(async () => { set(e => [...e, { version: '1.0', updateDataModel: { surfaceId: 'cf', path: '/', value } }]); }); };
  return { ...m, actions, push };
}
const type = async (input, value) => {
  await React.act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const now = () => new Date().toISOString();
const person = (id, text) => ({ id, key: 'main', from: { kind: 'person', name: 'dave' }, text, inReplyTo: '', at: now() });
const agentLine = (id, text, inReplyTo) => ({ id, key: 'main', from: { kind: 'agent', name: 'helper' }, text, inReplyTo, at: now() });
/** The log's children as kinds, in order: person, outgoing, pending (the agent's side of a line that waits), agent. */
const shape = container => [...container.querySelector('[role="log"]').children].flatMap(c => c.classList.contains('bma-empty') ? [] :
  [c.classList.contains('as-chat-outgoing') ? 'outgoing' : c.classList.contains('as-chat-awaiting') ? 'pending' : c.classList.contains('person') ? 'person' : 'agent']);

test('a press of Send draws the bubble before the feed answers, keeps the box\'s focus, and Send is disabled only while the box is empty', async () => {
  const { container, actions, unmount } = await page({ conversations: [] });
  const input = container.querySelector('input[aria-label="message"]');
  const sendButton = container.querySelector('form.send button[type="submit"]');
  assert.equal(sendButton.disabled, true, 'nothing to send yet');
  const times = [];
  for (const words of ['Where is my order?', 'And the invoice?']) {
    await type(input, words);
    assert.equal(sendButton.disabled, false, 'something to send, whether or not the agent is answering');
    sendButton.focus();   // a mouse press on Send takes the focus to the button, as a browser does
    const t0 = performance.now();
    await click(sendButton);
    times.push(performance.now() - t0);
    assert.equal(document.activeElement, input, 'the box keeps the focus');
    assert.equal(input.value, '', 'and is cleared');
    assert.equal(sendButton.disabled, true, 'empty again');
  }
  // both lines show at once, before the feed carries either back, each reading Sending, and both went out
  assert.deepEqual([...container.querySelectorAll('.as-chat-outgoing .text')].map(t => t.textContent), ['Where is my order?', 'And the invoice?']);
  assert.equal(container.querySelectorAll('.as-chat-outgoing .meta .as-state-sending[role="status"]').length, 2, 'Sending, announced, in each bubble\'s meta line');
  assert.deepEqual(actions.map(a => a.context.entry.text), ['Where is my order?', 'And the invoice?']);
  console.log(`# measured: press of Send to the bubble in the DOM, happy-dom: ${times.map(t => t.toFixed(1) + ' ms').join(', ')} (goal 16 ms in a browser; tools/chat-probe.mjs measures Chrome)`);
  await unmount();
});

test('thinking shows at once in a bubble on the agent\'s side, the progress takes its place, and the answer takes the same place', async () => {
  const { container, push, unmount } = await page({ conversations: [] });
  const input = container.querySelector('input[aria-label="message"]');
  await type(input, 'Which plan am I on?');
  await click(container.querySelector('form.send button[type="submit"]'));
  assert.deepEqual(shape(container), ['outgoing', 'pending'], 'thinking right under the sent line, before the feed answers');
  const status = () => container.querySelector('.as-chat-awaiting .as-chat-progress[role="status"]');
  assert.match(status().textContent, /helper is thinking/, 'announced with the agent\'s name');
  const asked = person('m-1', 'Which plan am I on?');
  await push({ conversations: [asked] });
  assert.deepEqual(shape(container), ['person', 'pending'], 'the feed carried the line back: the same two places');
  await push({ conversations: [asked], progress: [{ id: 'progress-m-1', key: 'main', inReplyTo: 'm-1', agent: 'helper', state: 'working', at: now(), steps: [{ label: 'asked the model', kind: 'tool', ref: '', at: now() }] }] });
  assert.deepEqual(shape(container), ['person', 'pending']);
  assert.equal(status().querySelector('span').textContent, 'working: asked the model', 'the progress in the thinking bubble\'s place');
  assert.ok([...status().querySelectorAll('button')].some(b => b.textContent === 'Stop'));
  await push({ conversations: [asked, agentLine('m-2', 'The Team plan.', 'm-1')], progress: [] });
  assert.deepEqual(shape(container), ['person', 'agent'], 'the answer where the bubble was, nothing left waiting');
  await unmount();
});

test('an answered line keeps the steps it showed once its progress is withdrawn, under its answer\'s text', async () => {
  const asked = person('m-1', 'Totals?');
  const answer = agentLine('m-2', 'Twelve.', 'm-1');
  const done = { id: 'progress-m-1', key: 'main', inReplyTo: 'm-1', agent: 'helper', state: 'completed', at: now(), steps: [{ label: 'read totals', kind: 'read', ref: '', at: now() }] };
  const { container, push, unmount } = await page({ conversations: [asked, answer], progress: [done] });
  const steps = () => container.querySelector('.line.agent .as-chat-steps button')?.textContent;
  assert.equal(steps(), '1 step');
  await push({ conversations: [asked, answer], progress: [] });
  assert.equal(steps(), '1 step', 'still there after the agent withdrew its progress');
  await unmount();
});

// the chat polish (srad/seamless-setup.md, "Build record: chat polish"; the real-model rerun of 2026-12-16): the answer
// landed 28 px below where thinking stood, because the steps row appeared above it, under the question, in the same
// moment. The browser counts no layout shift for that; tools/chat-probe.mjs measures the top edges in Chrome (goal 0 px,
// limit 2 px). Here: nothing is added above the answer as it lands, and the steps ride under the answer's text.
test('the answer takes the thinking bubble\'s exact place: nothing appears above it as it lands, and the steps go under its text', async () => {
  const asked = person('m-1', 'Which plan am I on?');
  const step = { label: 'asked the model', kind: 'tool', ref: '', at: now() };
  const working = { id: 'progress-m-1', key: 'main', inReplyTo: 'm-1', agent: 'helper', state: 'working', at: now(), steps: [step] };
  const { container, push, unmount } = await page({ conversations: [asked], progress: [working] });
  const log = container.querySelector('[role="log"]');
  const question = log.querySelector('.line.person');
  const before = question.outerHTML;
  assert.deepEqual(shape(container), ['person', 'pending']);
  await push({ conversations: [asked, agentLine('m-2', 'The Team plan.', 'm-1')], progress: [{ ...working, state: 'completed' }] });
  assert.deepEqual(shape(container), ['person', 'agent'], 'the answer where the bubble was');
  assert.equal(log.querySelector('.line.person'), question, 'the question keeps its element');
  assert.equal(question.outerHTML, before, 'and nothing was added to it, so the answer under it starts where thinking started');
  const bubble = log.querySelector('.line.agent .bubble');
  const parts = [...bubble.children].map(c => c.className);
  assert.ok(parts.indexOf('text') >= 0 && parts.indexOf('as-chat-controls') > parts.indexOf('text'), 'the steps row comes after the answer\'s text: ' + parts.join(', '));
  assert.equal(bubble.querySelector('.as-chat-controls .as-chat-steps button').textContent, '1 step');
  assert.equal(log.querySelectorAll('.as-chat-steps').length, 1, 'drawn once');
  await unmount();
});

test('a line the agent completed with no answer in the thread keeps its steps under itself', async () => {
  const asked = person('m-1', 'Archive it');
  const done = { id: 'progress-m-1', key: 'main', inReplyTo: 'm-1', agent: 'helper', state: 'completed', at: now(), steps: [{ label: 'archived', kind: 'write', ref: '', at: now() }] };
  const { container, unmount } = await page({ conversations: [asked], progress: [done] });
  assert.equal(container.querySelector('.line.person .as-chat-progress.as-state-completed .as-chat-steps button').textContent, '1 step');
  await unmount();
});

test('a failed line says why in the agent\'s words for the person, with Retry; the reason is not a step', async () => {
  const asked = person('m-1', 'Hello?');
  const failed = { id: 'progress-m-1', key: 'main', inReplyTo: 'm-1', agent: 'helper', state: 'failed', at: now(), steps: [
    { label: 'the model did not answer after 3 tries; the agent stopped', kind: 'tool', ref: 'ask', at: now() },
    { label: 'The assistant could not reach its model right now.', kind: 'tool', ref: 'reason', at: now() }] };
  const { container, unmount } = await page({ conversations: [asked], progress: [failed] });
  const row = container.querySelector('.as-chat-progress.as-state-failed');
  assert.equal(row.querySelector('span').textContent, 'The assistant could not reach its model right now.');
  assert.ok([...row.querySelectorAll('button')].some(b => b.textContent === 'Retry'));
  assert.ok([...row.querySelectorAll('button')].some(b => b.textContent === '1 step'), 'the reason is said, not listed as a step');
  assert.equal(ui.progressWords({ state: 'failed', steps: [] }), 'The agent stopped', 'no reason: the old words');
  await unmount();
});

// SPEC §6.1a.7 (test 10): ChatProgress version 2 carries the reason as message and code
const v2 = (inReplyTo, state, message, code, steps = []) => ({ schemaVersion: 2, id: 'progress-' + inReplyTo, key: 'main', inReplyTo, agent: 'helper', state, at: now(), steps, message, code });

test('a version 2 failed line reads its message, a rejected one its message with Retry, and neither lists a reason step', async () => {
  const failed = v2('m-1', 'failed', 'The assistant could not reach its model right now.', 'timeout',
    [{ label: 'the model did not answer after 3 tries; the agent stopped', kind: 'tool', ref: 'chat', at: now() }]);
  const rejected = v2('m-2', 'rejected', 'The assistant has used its allowance for now. Try again later.', 'budget');
  const { container, unmount } = await page({ conversations: [person('m-1', 'Hello?'), person('m-2', 'And now?')], progress: [failed, rejected] });
  const f = container.querySelector('.line[data-line="m-1"] .as-chat-progress.as-state-failed');
  assert.equal(f.querySelector('span').textContent, 'The assistant could not reach its model right now.');
  assert.ok([...f.querySelectorAll('button')].some(b => b.textContent === '1 step'));
  const r = container.querySelector('.line[data-line="m-2"] .as-chat-progress.as-state-rejected');
  assert.ok(r, 'a rejected line says so under the person\'s line');
  assert.equal(r.querySelector('span').textContent, 'The assistant has used its allowance for now. Try again later.');
  assert.ok([...r.querySelectorAll('button')].some(b => b.textContent === 'Retry'));
  // a v2 row reads its message, never an old reason step; a code alone reads the code's words
  assert.equal(ui.stopReason(v2('m', 'failed', '', 'timeout', [{ label: 'old words', kind: 'tool', ref: 'reason', at: now() }])), '');
  assert.equal(ui.progressWords(v2('m', 'failed', '', 'timeout')), 'The model did not answer');
  assert.equal(ui.progressWords(v2('m', 'rejected', '', '')), 'The agent declined this request');
  // each stop has its own words: a guardrail is not the provider refusing the agent's key, nor a busy provider
  assert.equal(ui.progressWords(v2('m', 'rejected', '', 'guardrail')), 'A safety check declined the request');
  assert.equal(ui.progressWords(v2('m', 'failed', '', 'model-refused')), 'The model provider turned the agent down');
  assert.equal(ui.progressWords(v2('m', 'failed', '', 'busy')), 'The model is busy right now');
  assert.ok(ui.TASK_STATES.includes('rejected') && ui.TASK_STATES.includes('auth-required'));
  await unmount();
});

test('an auth-required line waits on the agent\'s side saying it needs your sign-in', async () => {
  const { container, unmount } = await page({ conversations: [person('m-1', 'My deals?')], progress: [v2('m-1', 'auth-required', '', 'sign-in')] });
  const waiting = container.querySelector('.as-chat-progress.as-state-auth-required');
  assert.ok(waiting, 'the line waits, as input-required does');
  assert.equal(waiting.querySelector('span').textContent, 'needs your sign-in');
  assert.equal(container.querySelector('.as-state-failed, .as-state-stopped'), null, 'not read as stopped');
  assert.equal(ui.progressWords(v2('m', 'auth-required', '', '')), 'needs your sign-in');
  assert.equal(ui.progressWords(v2('m', 'auth-required', 'The assistant is waiting for your consent.', 'consent')), 'The assistant is waiting for your consent.');
  assert.equal(ui.progressWords(v2('m', 'input-required', '', 'confirm')), 'needs your confirmation');
  await unmount();
});

test('a failed line keeps its reason on the page once its row lapses', async () => {
  const asked = person('m-1', 'Hello?');
  const { container, push, unmount } = await page({ conversations: [asked], progress: [v2('m-1', 'failed', 'The assistant could not reach its model right now.', 'timeout')] });
  assert.equal(container.querySelector('.as-chat-progress.as-state-failed span').textContent, 'The assistant could not reach its model right now.');
  await push({ conversations: [asked], progress: [] });   // the row's lease lapsed
  const row = container.querySelector('.as-chat-progress.as-state-failed');
  assert.ok(row, 'still failed, not "The agent stopped"');
  assert.equal(row.querySelector('span').textContent, 'The assistant could not reach its model right now.');
  await unmount();
});

/** Makes the log its own scroller with the heights a browser would give it. */
function scrolling(log, sizes) {
  log.style.overflowY = 'auto';
  const moves = [];
  Object.defineProperty(log, 'scrollHeight', { get: () => sizes.height, configurable: true });
  Object.defineProperty(log, 'clientHeight', { get: () => sizes.client, configurable: true });
  Object.defineProperty(log, 'scrollTop', { get: () => sizes.top, set: v => { sizes.top = Math.min(v, sizes.height - sizes.client); moves.push({ top: v, how: 'jump' }); }, configurable: true });
  log.scrollTo = o => { sizes.top = Math.min(o.top, sizes.height - sizes.client); moves.push({ top: o.top, how: o.behavior }); };
  return moves;
}

test('scrolled up to read, a new line does not move the view; New messages shows and brings the end; at the end, new lines follow', async () => {
  const lines = Array.from({ length: 20 }, (_, i) => [person('q' + i, 'question ' + i), agentLine('a' + i, 'answer ' + i, 'q' + i)]).flat();
  const { container, push, unmount } = await page({ conversations: lines });
  const log = container.querySelector('[role="log"]');
  const sizes = { height: 2000, client: 400, top: 1600 };
  const moves = scrolling(log, sizes);
  // the person scrolls up with the wheel to read an earlier answer
  document.dispatchEvent(new Event('wheel'));
  sizes.top = 300;
  await React.act(async () => { log.dispatchEvent(new Event('scroll')); });
  sizes.height = 2200;
  await push({ conversations: [...lines, agentLine('late', 'a late answer', 'q19')] });
  assert.equal(sizes.top, 300, 'the view stays where the person reads');
  assert.equal(moves.length, 0, 'no scroll at all');
  const pill = [...container.querySelectorAll('.as-chat-new button')].find(b => b.textContent.startsWith('New messages'));
  assert.ok(pill, 'New messages shows instead');
  await click(pill);
  assert.equal(sizes.top, sizes.height - sizes.client, 'pressing it brings the end');
  assert.equal(container.querySelector('.as-chat-new button'), null, 'and it goes');
  // at the end, a new line follows smoothly
  moves.length = 0;
  await React.act(async () => { log.dispatchEvent(new Event('scroll')); });
  sizes.height = 2400;
  await push({ conversations: [...lines, agentLine('late', 'a late answer', 'q19'), agentLine('later', 'and another', 'q19')] });
  assert.deepEqual(moves, [{ top: 2400, how: 'smooth' }], 'followed, smoothly');
  assert.equal(container.querySelector('.as-chat-new button'), null);
  await unmount();
});

test('a person who asks for reduced motion is followed without a smooth scroll; their own line always brings the end', async () => {
  const realMatch = Object.getOwnPropertyDescriptor(globalThis, 'matchMedia');
  Object.defineProperty(globalThis, 'matchMedia', { value: q => ({ matches: /reduce/.test(q), media: q, addEventListener() {}, removeEventListener() {} }), configurable: true, writable: true });
  try {
    const { container, unmount } = await page({ conversations: [person('q0', 'first'), agentLine('a0', 'first answer', 'q0')] });
    const log = container.querySelector('[role="log"]');
    const sizes = { height: 1000, client: 400, top: 0 };
    const moves = scrolling(log, sizes);
    document.dispatchEvent(new Event('wheel'));
    await React.act(async () => { log.dispatchEvent(new Event('scroll')); });   // scrolled up: at 0 of 600
    sizes.height = 1100;
    await type(container.querySelector('input[aria-label="message"]'), 'my own line');
    await click(container.querySelector('form.send button[type="submit"]'));
    assert.deepEqual(moves, [{ top: 1100, how: 'jump' }], 'brought to the end, with no smooth scroll');
    await unmount();
  } finally {
    if (realMatch) Object.defineProperty(globalThis, 'matchMedia', realMatch); else delete globalThis.matchMedia;
  }
});

test('a growing answer keeps the elements of its earlier blocks, so they are not drawn again', async () => {
  const asked = person('m-1', 'List them');
  const grow = text => ({ ...agentLine('m-2', text, 'm-1'), format: 'text/markdown' });
  const { container, push, unmount } = await page({ conversations: [asked, grow('First block.')] });
  const first = container.querySelector('.line.agent .text p');
  await push({ conversations: [asked, grow('First block.\n\n- one\n- two')] });
  await push({ conversations: [asked, grow('First block.\n\n- one\n- two\n- three\n\nDone.')] });
  assert.equal(container.querySelector('.line.agent .text p'), first, 'the same paragraph element');
  assert.deepEqual([...container.querySelectorAll('.line.agent li')].map(li => li.textContent), ['one', 'two', 'three']);
  await unmount();
});

test('an answer whose question the agent still works on gets its controls once it ends, so they do not slide down as it grows', async () => {
  const asked = person('m-1', 'Explain');
  const working = { id: 'progress-m-1', key: 'main', inReplyTo: 'm-1', agent: 'helper', state: 'working', at: now(), steps: [] };
  const part = agentLine('m-2', 'The first part', 'm-1');
  const { container, push, unmount } = await page({ conversations: [asked, part], progress: [working] });
  assert.equal(container.querySelector('.line.agent .as-chat-controls'), null, 'no Copy or Retry under a part');
  await push({ conversations: [asked, { ...part, text: 'The first part, and the rest.' }], progress: [{ ...working, state: 'completed' }] });
  assert.ok(container.querySelector('.line.agent .as-chat-controls'), 'the controls under the whole answer');
  await unmount();
});

/** Makes the log a scroller whose smooth scroll stops short, as a browser's does when the thread grows under it or a check comes early. */
function shortScrolling(log, sizes) {
  const moves = scrolling(log, sizes);
  log.scrollTo = o => { sizes.top = Math.round((sizes.top + Math.min(o.top, sizes.height - sizes.client)) / 2); moves.push({ top: o.top, how: o.behavior }); };
  return moves;
}
const settle = () => new Promise(r => setTimeout(r, 650));   // the chat's smooth scroll has 450 ms before it jumps the rest

test('the person\'s own line brings the end into view however far up they read: a jump when it is more than a screen away', async () => {
  const lines = Array.from({ length: 20 }, (_, i) => [person('q' + i, 'question ' + i), agentLine('a' + i, 'answer ' + i, 'q' + i)]).flat();
  const { container, push, unmount } = await page({ conversations: lines });
  const log = container.querySelector('[role="log"]');
  const sizes = { height: 2000, client: 400, top: 1600 };
  const moves = shortScrolling(log, sizes);
  document.dispatchEvent(new Event('wheel'));
  sizes.top = 100;
  await React.act(async () => { log.dispatchEvent(new Event('scroll')); });   // scrolled far up: 1500 px from the end
  sizes.height = 2100;
  await type(container.querySelector('input[aria-label="message"]'), 'my own line');
  await click(container.querySelector('form.send button[type="submit"]'));
  assert.deepEqual(moves, [{ top: 2100, how: 'jump' }], 'at once, no smooth scroll over many screens');
  assert.equal(sizes.top, sizes.height - sizes.client, 'the end, where the line is');
  // then the reply follows while the person stays at the end
  await React.act(async () => { log.dispatchEvent(new Event('scroll')); });
  moves.length = 0;
  sizes.height = 2200;
  await push({ conversations: [...lines, agentLine('r', 'the reply', 'q19')] });
  assert.deepEqual(moves, [{ top: 2200, how: 'smooth' }], 'the reply followed');
  assert.equal(container.querySelector('.as-chat-new button'), null, 'no New messages at the end');
  await unmount();
});

test('a smooth scroll to the end that stops short is finished: the own line and New messages both reach the end', async () => {
  const lines = Array.from({ length: 20 }, (_, i) => [person('q' + i, 'question ' + i), agentLine('a' + i, 'answer ' + i, 'q' + i)]).flat();
  const { container, push, unmount } = await page({ conversations: lines });
  const log = container.querySelector('[role="log"]');
  const sizes = { height: 2000, client: 400, top: 1600 };
  const moves = shortScrolling(log, sizes);
  // near the end (within a screen): own send scrolls smoothly, stops short, and the chat finishes it
  document.dispatchEvent(new Event('wheel'));
  sizes.top = 1400;
  await React.act(async () => { log.dispatchEvent(new Event('scroll')); });
  sizes.height = 2100;
  await type(container.querySelector('input[aria-label="message"]'), 'near the end');
  await click(container.querySelector('form.send button[type="submit"]'));
  assert.deepEqual(moves.map(m => m.how), ['smooth'], 'near: smooth');
  assert.ok(sizes.top < sizes.height - sizes.client, 'the smooth scroll stopped short');
  await settle();
  assert.equal(sizes.top, sizes.height - sizes.client, 'finished: the end');
  assert.deepEqual(moves.map(m => m.how), ['smooth', 'jump']);
  // New messages, near: the same
  moves.length = 0;
  document.dispatchEvent(new Event('wheel'));
  sizes.top = 1500;
  await React.act(async () => { log.dispatchEvent(new Event('scroll')); });
  sizes.height = 2200;
  await push({ conversations: [...lines, agentLine('late', 'a late answer', 'q19')] });
  const pill = () => [...container.querySelectorAll('.as-chat-new button')].find(b => b.textContent.startsWith('New messages'));
  assert.ok(pill(), 'New messages shows');
  await click(pill());
  await settle();
  assert.equal(sizes.top, sizes.height - sizes.client, 'pressing it reaches the end');
  // New messages, far: a jump at once
  moves.length = 0;
  document.dispatchEvent(new Event('wheel'));
  sizes.top = 0;
  await React.act(async () => { log.dispatchEvent(new Event('scroll')); });
  sizes.height = 2300;
  await push({ conversations: [...lines, agentLine('late', 'a late answer', 'q19'), agentLine('later', 'another', 'q19')] });
  await click(pill());
  assert.deepEqual(moves, [{ top: 2300, how: 'jump' }], 'far: at once');
  assert.equal(sizes.top, sizes.height - sizes.client);
  await unmount();
});

// the composer stays put (the rerun: on a short thread the Send box moved down 161 px twice per exchange): the log keeps one
// height whatever its length, and in the conversation and workspace layouts the chat fills its pane, the thread scrolling
// above the Send box. happy-dom draws no layout, so this reads the rules; tools/chat-probe.mjs measures the box in Chrome
// (goal 0 px moved, in each layout).
test('the stylesheet anchors the Send box: the log keeps one height, and in the conversation and workspace layouts the chat fills its pane', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../dist/a2ui-react.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = sel => { const m = css.match(new RegExp('(^|\\})\\s*' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}', 'm')); return m ? m[2] : ''; };
  const log = rule('.as-chat .log');
  assert.match(log, /(^|;)\s*height:\s*min\(480px, 70vh\)/, 'one height, not a max-height the log grows into: ' + log);
  assert.doesNotMatch(log, /max-height/);
  assert.match(log, /position:\s*relative/, 'the containing block of what it holds, so a hidden status never stretches the pane');
  const fill = rule('.as-conversation-chat .as-chat .log, .as-workspace-chat .as-chat .log');
  assert.match(fill, /flex:\s*1 1 0/, 'in a layout the thread takes the height the pane leaves: ' + fill);
  assert.doesNotMatch(css, /\.as-(conversation|workspace)-chat \.as-chat \.log\s*\{[^}]*overflow:\s*visible/, 'the thread scrolls itself, not the page');
  assert.match(css, /(^|\})\s*\.as-conversation-chat\s*\{[^}]*height:\s*calc\(100cqh/, 'the conversation\'s chat column is the height that shows');
  assert.match(css, /\.as-workspace-chat :has\(\.as-chat\)/, 'each box that wraps the chat in the workspace is a flex column');
});
