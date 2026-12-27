// The third-party pack contract (@agentspaces/a2ui-react/thirdparty): a pack's catalog is checked when it is defined
// (ids, UAX #31 names, closed schemas, one implementation per component, a style sheet that stays in its shadow root);
// each component's properties are checked as it draws; each draws in its own error boundary and shadow root, with the
// look reaching it only through the --as-* token bridge; it gets a narrow context; and registerPack loads a pack's code
// only when a surface first draws one of its components.
import test from 'node:test';
import assert from 'node:assert/strict';
import { draw, envelope, React } from './setup.mjs';

const tp = await import('../dist/thirdparty.js');
const quiet = async run => { const was = console.error; console.error = () => undefined; try { return await run(); } finally { console.error = was; } };

const schema = (props, required = []) => ({ type: 'object', additionalProperties: false, required: ['component', ...required],
  properties: { component: { const: 'X' }, id: { type: 'string' }, ...props } });
const good = () => ({
  catalog: { catalogId: 'pack-test', version: '1.0.0', components: {
    Badge2: schema({ label: { type: 'string', minLength: 1, maxLength: 40 }, tone: { type: 'string', enum: ['good', 'critical'] }, count: { type: 'integer', minimum: 0 } }, ['label']),
    Boom: schema({ label: { type: 'string' } }, ['label']),
  } },
  components: {
    Badge2: { css: ':host{display:inline-block} .b{border-radius:var(--as-radius);background:var(--as-accent);color:var(--as-accent-ink)}',
      render: ({ props, ctx, tokens }) => React.createElement('span', { className: 'b', 'data-badge': props.id, 'data-ctx': Object.keys(ctx).sort().join(','), style: { borderColor: tokens.line } },
        `${props.label}${props.count === undefined ? '' : ' ' + props.count}`) },
    Boom: { render: () => { throw new Error('the library broke'); } },
  },
});

test('a pack that keeps the contract is defined; its names and catalog id are its own', () => {
  const pack = tp.definePack(good());
  assert.equal(pack.catalogId, 'pack-test');
  assert.deepEqual([...pack.names], ['Badge2', 'Boom']);
  assert.ok(Object.isFrozen(pack.hosts));
});

test('component names are UAX #31 identifiers and catalog ids are lower-case words', () => {
  for (const ok of ['Rating', 'Ünïcode', '_private', 'Q2']) assert.ok(tp.PACK_NAME.test(ok), ok);
  for (const bad of ['9lives', 'two words', 'hy-phen', '', 'a'.repeat(65), 'dot.ted']) assert.ok(!tp.PACK_NAME.test(bad), bad);
  for (const bad of ['Pack', 'p', '-pack', 'pack_x', 'https://x.example/c']) assert.ok(!tp.PACK_ID.test(bad), bad);
  const named = good();
  named.catalog.components['bad-name'] = schema({});
  named.components['bad-name'] = { render: () => null };
  assert.throws(() => tp.definePack(named), e => e instanceof tp.PackError && e.problems.some(p => p.includes('bad-name is not an identifier')));
  const id = good();
  id.catalog.catalogId = 'Pack Test';
  assert.throws(() => tp.definePack(id), e => e.problems.some(p => p.includes('catalog id Pack Test')));
});

test('a schema must be a closed object schema, self-contained, requiring only what it declares', () => {
  const open = good();
  delete open.catalog.components.Badge2.additionalProperties;
  open.catalog.components.Boom.properties.label = { $ref: 'https://elsewhere.example/s.json' };
  open.catalog.components.Boom.required = ['component', 'label', 'ghost'];
  const problems = tp.checkPack(open);
  assert.ok(problems.some(p => p.includes('Badge2\'s schema is closed')), 'open schema');
  assert.ok(problems.some(p => p.includes('refers elsewhere')), 'remote $ref');
  assert.ok(problems.some(p => p.includes('requires ghost, which it does not declare')), 'undeclared required');
});

test('every declared component is implemented and every implemented one declared', () => {
  const def = good();
  delete def.components.Boom;
  def.components.Extra = { render: () => null };
  const problems = tp.checkPack(def);
  assert.ok(problems.includes('Boom is declared but not implemented'));
  assert.ok(problems.includes('Extra is implemented but not declared'));
});

test('a style sheet that would reach outside its shadow root or load anything is refused', () => {
  for (const [css, what] of [['@import "https://x.example/a.css";', '@import'], ['.a{background:url(https://x.example/t.png)}', 'url()'],
    [':root{--as-accent:red}', 'global selector'], ['body{margin:0}', 'global selector'], ['html,.a{color:red}', 'global selector'],
    ['@font-face{font-family:x;src:local(x)}', '@font-face'], ['.a{width:expression(alert(1))}', 'expression()'], ['.a{x:javascript:alert(1)}', 'javascript:'],
    ['</style><script>alert(1)</script>', 'style tag']]) {
    const problems = tp.cssProblems(css);
    assert.ok(problems.some(p => p.includes(what)), `${css} -> ${problems}`);
  }
  assert.deepEqual(tp.cssProblems(':host{display:block} .b{color:var(--as-ink)} .body-copy{margin:0}'), [], 'a scoped sheet passes; a class named body-copy is no global selector');
});

test('a pack component draws in a shadow root of its own with its style inside it and none in the page', async () => {
  const pack = tp.definePack(good());
  const headStyles = document.head.querySelectorAll('style').length;
  const { registerComponents, define } = await import('../dist/index.js');
  registerComponents('pack-test', { Badge2: define('Badge2', pack.hosts.Badge2) });
  const p = await draw(envelope('s1', [{ id: 'b1', component: 'Badge2', '@catalogId': 'pack-test', label: 'Open', count: 3 }]));
  const host = p.container.querySelector('[data-as-pack="pack-test"][data-as-component="Badge2"]');
  assert.ok(host, 'the host element');
  assert.ok(host.shadowRoot, 'a shadow root');
  assert.equal(host.shadowRoot.querySelector('[data-badge="b1"]').textContent, 'Open 3', 'the component inside it');
  assert.ok(host.shadowRoot.querySelector('style').textContent.includes('var(--as-accent)'), 'its style inside the shadow root');
  assert.equal(document.head.querySelectorAll('style').length, headStyles, 'no style added to the page');
  assert.equal(p.container.querySelector('[data-badge]'), null, 'nothing of it in the page\'s own tree');
  // the token bridge: each --as-* token is the look's variable with the default look's value behind it
  assert.equal(host.style.getPropertyValue('--as-accent'), 'var(--bma-color-accent, #2f6fed)');
  assert.equal(tp.tokens.line, 'var(--as-line)');
  assert.deepEqual(Object.keys(tp.tokenBridge()).every(k => k.startsWith('--as-')), true);
  await p.unmount();
});

test('a component gets a narrow context: the data model and its own actions, no agent calls, uploads or files', async () => {
  const pack = tp.definePack(good());
  const { registerComponents, define } = await import('../dist/index.js');
  registerComponents('pack-test', { Badge2: define('Badge2', pack.hosts.Badge2) });
  const p = await draw(envelope('s2', [{ id: 'b2', component: 'Badge2', '@catalogId': 'pack-test', label: 'Ctx' }]));
  const host = p.container.querySelector('[data-as-pack="pack-test"]');
  assert.equal(host.shadowRoot.querySelector('[data-badge="b2"]').dataset.ctx, 'act,componentId,get,set,subscribe,surfaceId');
  await p.unmount();
});

test('a component follows a data value through subscribe: another component\'s write reaches it without a redraw of its own', async () => {
  const pack = tp.definePack({
    catalog: { catalogId: 'pack-follow', version: '1.0.0', components: {
      Shown: { ...schema({ label: { type: 'string' } }, ['label']), properties: { component: { const: 'Shown' }, id: { type: 'string' }, label: { type: 'string' } } },
      Bump: { ...schema({ label: { type: 'string' } }, ['label']), properties: { component: { const: 'Bump' }, id: { type: 'string' }, label: { type: 'string' } } },
    } },
    components: {
      Shown: { render: ({ ctx }) => {
        const [n, setN] = React.useState(() => ctx.get('/n'));
        React.useEffect(() => ctx.subscribe('/n', setN), [ctx]);
        return React.createElement('output', { 'data-shown': '' }, String(n));
      } },
      Bump: { render: ({ ctx, props }) => React.createElement('button', { type: 'button', onClick: () => ctx.set('/n', (ctx.get('/n') ?? 0) + 1) }, props.label) },
    },
  });
  const { registerComponents, define } = await import('../dist/index.js');
  registerComponents('pack-follow', { Shown: define('Shown', pack.hosts.Shown), Bump: define('Bump', pack.hosts.Bump) });
  const p = await draw([...envelope('s-follow', [{ id: 'a', component: 'Shown', '@catalogId': 'pack-follow', label: 'n' }, { id: 'b', component: 'Bump', '@catalogId': 'pack-follow', label: 'More' }]),
    { version: '1.0', updateDataModel: { surfaceId: 's-follow', path: '/n', value: 1 } }]);
  const [shown, bump] = [...p.container.querySelectorAll('[data-as-pack="pack-follow"]')].map(h => h.shadowRoot);
  assert.equal(shown.querySelector('[data-shown]').textContent, '1');
  await React.act(async () => { bump.querySelector('button').click(); });
  assert.equal(shown.querySelector('[data-shown]').textContent, '2', 'the write reached the other component');
  await p.unmount();
});

test('properties are checked as the component draws: a wrong one is a fault naming it, and the sibling draws', async () => {
  await quiet(async () => {
    const pack = tp.definePack(good());
    const { registerComponents, define } = await import('../dist/index.js');
    registerComponents('pack-test', { Badge2: define('Badge2', pack.hosts.Badge2) });
    const p = await draw(envelope('s3', [
      { id: 'wrong', component: 'Badge2', '@catalogId': 'pack-test', label: 'x', tone: 'loud', count: -1, extra: true },
      { id: 'right', component: 'Badge2', '@catalogId': 'pack-test', label: 'fine' },
    ]));
    const hosts = [...p.container.querySelectorAll('[data-as-pack="pack-test"]')];
    const notice = hosts[0].shadowRoot.querySelector('[role="alert"].as-fault');
    assert.ok(notice, 'the wrong one draws its notice');
    assert.equal(notice.dataset.faultType, 'pack-test/Badge2', 'named by its pack and component');
    assert.equal(hosts[1].shadowRoot.querySelector('[data-badge="right"]').textContent, 'fine', 'the sibling draws');
    const problems = tp.checkProps('Badge2', good().catalog.components.Badge2, { id: 'w', component: 'Badge2', label: 'x', tone: 'loud', count: -1, extra: true });
    assert.deepEqual(problems.sort(), ['Badge2 has no property extra', 'Badge2.count is at least 0', 'Badge2.tone is one of "good", "critical"'].sort());
    assert.deepEqual(tp.checkProps('Badge2', good().catalog.components.Badge2, { id: 'w', component: 'Badge2' }), ['Badge2 requires label']);
    await p.unmount();
  });
});

test('a component whose library throws is held in its own boundary; the pack\'s other components draw', async () => {
  await quiet(async () => {
    const pack = tp.definePack(good());
    const { registerComponents, define } = await import('../dist/index.js');
    registerComponents('pack-test', { Badge2: define('Badge2', pack.hosts.Badge2), Boom: define('Boom', pack.hosts.Boom) });
    const p = await draw(envelope('s4', [
      { id: 'boom', component: 'Boom', '@catalogId': 'pack-test', label: 'x' },
      { id: 'ok', component: 'Badge2', '@catalogId': 'pack-test', label: 'still here' },
    ]));
    const [boom, ok] = [...p.container.querySelectorAll('[data-as-pack="pack-test"]')];
    const notice = boom.shadowRoot.querySelector('.as-fault');
    assert.equal(notice?.textContent, 'The pack-test/Boom boom could not be drawn.');
    assert.equal(ok.shadowRoot.querySelector('[data-badge="ok"]').textContent, 'still here');
    await p.unmount();
  });
});

test('registerPack loads a pack only when a surface first draws one of its components', async () => {
  let loads = 0;
  const def = good();
  def.catalog.catalogId = 'pack-lazy';
  tp.registerPack('pack-lazy', ['Badge2', 'Boom'], async () => { loads++; return { default: tp.definePack(def) }; });
  const none = await draw(envelope('s5', [{ id: 't', component: 'Text', text: 'no pack here' }]));
  assert.equal(loads, 0, 'not loaded for a surface that draws none of it');
  await none.unmount();
  const p = await draw(envelope('s6', [{ id: 'lz', component: 'Badge2', '@catalogId': 'pack-lazy', label: 'Lazy' }]));
  await React.act(async () => { await new Promise(r => setTimeout(r, 0)); });
  assert.equal(loads, 1, 'loaded once');
  const host = p.container.querySelector('[data-as-pack="pack-lazy"]');
  assert.equal(host?.shadowRoot.querySelector('[data-badge="lz"]').textContent, 'Lazy');
  await p.unmount();
});

test('a loaded pack that is not the one registered draws a fault, not someone else\'s components', async () => {
  await quiet(async () => {
    tp.registerPack('pack-swapped', ['Badge2'], async () => ({ default: tp.definePack(good()) }));   // its catalog id is pack-test
    const p = await draw(envelope('s7', [{ id: 'sw', component: 'Badge2', '@catalogId': 'pack-swapped', label: 'x' }]));
    await React.act(async () => { await new Promise(r => setTimeout(r, 0)); });
    const notice = p.container.querySelector('[data-fault-id="sw"]');
    assert.ok(notice, 'the fault notice in its place');
    assert.ok(p.problems.some(m => m.includes('the pack loaded for pack-swapped is pack-test')), p.problems.join(' | '));
    await p.unmount();
  });
});

test('registerPack refuses a bad catalog id or component name before anything loads', () => {
  assert.throws(() => tp.registerPack('Bad Id', ['X'], async () => ({})), tp.PackError);
  assert.throws(() => tp.registerPack('pack-ok', ['not-a-name'], async () => ({})), tp.PackError);
});
