// Containment: a component that throws while it renders, or from a hook, draws a notice that names its id and type, in
// place of itself. Its siblings still draw and still take a person's action, another surface keeps drawing, and the
// fault is named in a problem. A new version of the component's properties gets a fresh try.
import test from 'node:test';
import assert from 'node:assert/strict';
import { draw, click, React, ui } from './setup.mjs';

// React reports a caught render error on the console; the tests expect them, so they keep the output quiet
const quiet = async run => { const was = console.error; console.error = () => undefined; try { return await run(); } finally { console.error = was; } };

function useBroken(props) {
  // a hook fault: an effect that throws once the component has drawn
  React.useEffect(() => { if (props.boom) throw new Error('the hook broke'); }, [props.boom]);
}

ui.registerComponents('fault-test', {
  RenderFault: ui.define('RenderFault', ({ props }) => { if (props.boom) throw new Error('the render broke'); return React.createElement('span', { 'data-ok': props.id }, 'drawn again'); }),
  HookFault: ui.define('HookFault', ({ props }) => { useBroken(props); return React.createElement('span', null, 'hook part'); }),
});
ui.registerAlias('fault-test', ['agentspaces-viz']);

const surface = (id, components) => [
  { version: '1.0', createSurface: { surfaceId: id, catalogId: 'fault-test' } },
  { version: '1.0', updateComponents: { surfaceId: id, components: [{ id: 'root', component: 'Column', children: components.map(c => c.id) }, ...components] } },
];
const bar = { id: 'bar', component: 'Toolbar', title: 'Desk', actions: [{ label: 'Refresh', action: 'refresh' }] };

test('a render fault and a hook fault are contained; the sibling draws and takes its action', async () => {
  await quiet(async () => {
    const p = await draw([
      ...surface('one', [{ id: 'chart1', component: 'RenderFault', boom: true }, { id: 'hooked', component: 'HookFault', boom: true }, bar]),
      ...surface('two', [{ id: 'notice', component: 'Notice', severity: 'info', title: 'Still here', text: 'The other surface draws.' }]),
    ]);
    const faults = [...p.container.querySelectorAll('[role="alert"].as-fault')];
    assert.deepEqual(faults.map(f => [f.dataset.faultId, f.dataset.faultType]), [['chart1', 'RenderFault'], ['hooked', 'HookFault']], 'each fault in its own place');
    assert.equal(faults[0].textContent, 'The RenderFault chart1 could not be drawn.', 'the notice names the type and the id');
    const refresh = [...p.container.querySelectorAll('button')].find(b => b.textContent === 'Refresh');
    assert.ok(refresh, 'the sibling still draws');
    await click(refresh);
    assert.equal(p.actions.at(-1)?.name, 'refresh', 'and still takes the action');
    assert.ok(p.text().includes('The other surface draws.'), 'another surface keeps drawing');
    assert.ok(p.problems.some(m => m.includes('RenderFault chart1') && m.includes('the render broke')), 'the render fault is a problem');
    assert.ok(p.problems.some(m => m.includes('HookFault hooked') && m.includes('the hook broke')), 'the hook fault is a problem');
    await p.unmount();
  });
});

test('a corrected update of a faulted component draws it again', async () => {
  await quiet(async () => {
    const first = surface('fix', [{ id: 'chart2', component: 'RenderFault', boom: true }, bar]);
    const props = { envelopes: first, onProblem: () => undefined, onAction: () => undefined };
    const { mount } = await import('./setup.mjs');
    let setEnvelopes;
    function Host() { const [envelopes, set] = React.useState(first); setEnvelopes = set; return React.createElement(ui.Surfaces, { ...props, envelopes }); }
    const m = await mount(React.createElement(Host));
    assert.ok(m.container.querySelector('[data-fault-id="chart2"]'), 'faulted first');
    await React.act(async () => { setEnvelopes([...first, { version: '1.0', updateComponents: { surfaceId: 'fix', components: [{ id: 'chart2', component: 'RenderFault', boom: false }] } }]); });
    assert.equal(m.container.querySelector('[data-fault-id="chart2"]'), null, 'the fault cleared');
    assert.ok(m.container.querySelector('[data-ok="chart2"]'), 'and the component drew');
    await m.unmount();
  });
});

test('a surface-level fault is contained to its surface: through Surfaces, a surface that throws outside any component draws its notice and the others draw', async () => {
  await quiet(async () => {
    // a catalog entry drawn by a bare React function (not through define, so no component boundary of its own) that
    // throws: @a2ui/react draws it inside the surface, so only the surface's boundary (surfaces.tsx) can hold it
    const { z } = await import('zod');
    ui.registerComponents('surface-fault-test', { Hollow: { name: 'Hollow', schema: z.object({}).passthrough(), render: () => { throw new Error('the surface broke'); } } });
    const envelopes = [
      { version: '1.0', createSurface: { surfaceId: 'broken', catalogId: 'surface-fault-test' } },
      { version: '1.0', updateComponents: { surfaceId: 'broken', components: [{ id: 'root', component: 'Hollow' }] } },
      ...surface('ok', [bar]),
    ];
    const problems = [];
    const { mount } = await import('./setup.mjs');
    const m = await mount(React.createElement(ui.Surfaces, { envelopes, onProblem: p => problems.push(p), onAction: () => undefined }));
    const notice = m.container.querySelector('[data-surface-id="broken"] [role="alert"].as-fault-surface');
    assert.ok(notice, 'the surface draws its notice: ' + m.container.innerHTML.slice(0, 300));
    assert.equal(notice.textContent, 'The surface broken could not be drawn.');
    assert.ok([...m.container.querySelectorAll('[data-surface-id="ok"] button')].some(b => b.textContent === 'Refresh'), 'the other surface still draws');
    assert.ok(problems.some(p => /the surface broken could not be drawn/.test(p)), problems.join('; '));
    await m.unmount();
  });
});
