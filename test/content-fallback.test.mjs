// Content that comes from the content swarm (a shared file's text) may be slow or may never arrive, when the only holder
// is unreachable. The page says so in words a screen reader announces: while the fetch is pending the preview is
// aria-busy, and once it fails the preview says it is unavailable and why, as a note. A pending fetch belongs to the
// preview that asked: one fetch per file shown, none for a redraw of the same file, and an answer that arrives after the
// preview is gone changes nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { React, mount, ui } from './setup.mjs';

const files = [{ id: 'n', name: 'notes.txt', mediaType: 'text/plain', bytes: 40, root: 'r-n', path: 'notes.txt' }];

function envelopes(file = 'n') {
  return [
    { version: '1.0', createSurface: { surfaceId: 'cf', catalogId: 'agentspaces-widgets' } },
    { version: '1.0', updateComponents: { surfaceId: 'cf', components: [{ id: 'root', component: 'Column', children: ['preview'] }, { id: 'preview', component: 'FilePreview', file, files: '/files' }] } },
    { version: '1.0', updateDataModel: { surfaceId: 'cf', path: '/', value: { files } } },
  ];
}

/** A file source whose fetches the test settles by hand, counting what is still open. */
function source() {
  const open = [];
  ui.fileSources.set('cf', { url: () => '', text: () => new Promise((resolve, reject) => open.push({ resolve, reject })) });
  return open;
}

const flush = () => React.act(async () => { await new Promise(r => setTimeout(r, 0)); });

test('a pending fetch shows a busy preview, and a failed one says it is unavailable and why', async () => {
  const open = source();
  const m = await mount(React.createElement(ui.Surfaces, { envelopes: envelopes() }));
  await flush();
  const body = () => m.container.querySelector('[data-component="FilePreview"]');
  const busy = body().querySelector('[aria-busy="true"]');
  assert.ok(busy, 'the preview is busy while the swarm fetches');
  assert.match(busy.textContent, /Loading/);
  assert.equal(open.length, 1, 'one fetch for the file shown');
  await React.act(async () => { open[0].reject(new Error('no holder of r-n answered')); await new Promise(r => setTimeout(r, 0)); });
  const note = body().querySelector('[role="note"]');
  assert.ok(note, 'the failure is a note');
  assert.match(note.textContent, /Preview unavailable: no holder of r-n answered/);
  assert.equal(body().querySelector('[aria-busy="true"]'), null);
  // the Download link stays, so the person can try the file again
  assert.ok(body().querySelector('.as-preview-head'));
  await m.unmount();
  ui.fileSources.delete('cf');
});

test('a redraw of the same file starts no second fetch, and an answer after the preview is gone changes nothing', async () => {
  const open = source();
  let redraw;
  function Host() {
    const [n, setN] = React.useState(0);
    redraw = () => setN(n + 1);
    return React.createElement(ui.Surfaces, { envelopes: envelopes(), key: 'cf' });
  }
  const m = await mount(React.createElement(Host));
  await flush();
  await React.act(async () => { redraw(); await new Promise(r => setTimeout(r, 0)); });
  assert.equal(open.length, 1, 'the redraw reuses the fetch it has');
  await m.unmount();
  // the answer lands after the preview is gone: no update of an unmounted component, no error
  const errors = [];
  const was = console.error;
  console.error = (...a) => errors.push(a.join(' '));
  try {
    open[0].resolve('late words');
    await new Promise(r => setTimeout(r, 10));
  } finally {
    console.error = was;
  }
  assert.deepEqual(errors, []);
  ui.fileSources.delete('cf');
});
