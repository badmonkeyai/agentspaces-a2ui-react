// A host that is still sending (outcome state "sending" at /form/<id>/_outcome): it sends the action again by itself, as a
// page does while the application asks it to try again shortly. The component stays calm and takes no second press: a
// Stepper says "Sending…", a Form "Saving…", a Toolbar "Sending…", each with its button held, never an alert; the
// answer after it (saved, refused) is shown as usual.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, click, React, ui, envelope } from './setup.mjs';

const settle = () => React.act(async () => { await Promise.resolve(); });
const outcome = (surfaceId, id, value) => ({ version: '1.0', updateDataModel: { surfaceId, path: `/form/${id}/_outcome`, value } });
const byText = (root, sel, text) => [...root.querySelectorAll(sel)].find(b => b.textContent.trim() === text);

/** A host that draws the envelopes it is given, hears each action, and answers only when the test pushes. */
async function host(first) {
  const heard = [];
  let push;
  function Host() {
    const [list, setList] = React.useState(first);
    push = more => setList(l => [...l, ...more]);
    return React.createElement(ui.Surfaces, { envelopes: list, onAction: a => heard.push(a) });
  }
  const m = await mount(React.createElement(Host));
  return { ...m, heard, push: async more => { await React.act(async () => { push(more); }); await settle(); } };
}

test('ui.outcomeOf takes "sending" and its words are calm, never an alert', () => {
  const o = ui.outcomeOf({ state: 'sending', n: 3 });
  assert.deepEqual(o, { state: 'sending', message: undefined, n: 3 });
  assert.deepEqual(ui.outcomeLine(o, 'Saved.'), { text: 'Sending…', alert: false });
});

test('a Stepper says "Sending…" and holds its submit while its host still sends, then "Submitted."', async () => {
  localStorage.clear();
  const stepper = { id: 'wizard', component: 'Stepper', title: 'Feedback', submitAction: 'send', steps: [{ id: 'one', title: 'One', fields: [{ name: 'comment', label: 'Comment' }] }] };
  const p = await host(envelope('wz', [stepper], undefined, 'agentspaces-work'));
  await click(byText(p.container, 'button', 'Submit'));
  assert.equal(p.heard.length, 1);
  await p.push([outcome('wz', 'wizard', { state: 'sending', n: 1 })]);
  const said = p.container.querySelector('.as-stepper [role="status"]');
  assert.equal(said?.textContent, 'Sending…');
  assert.equal(p.container.querySelector('.as-stepper [role="alert"]'), null, 'no alert while it sends');
  assert.equal(byText(p.container, 'button', 'Submit').disabled, true, 'the submit is held');
  await click(byText(p.container, 'button', 'Submit'));
  await p.push([outcome('wz', 'wizard', { state: 'sending', n: 2 })]);
  assert.equal(byText(p.container, 'button', 'Submit').disabled, true, 'still held after the next resend');
  assert.equal(p.heard.length, 1, 'no second submit');
  await p.push([outcome('wz', 'wizard', { state: 'saved', n: 3 })]);
  assert.match(p.container.textContent, /Submitted\./);
  assert.equal(byText(p.container, 'button', 'Submit').disabled, false);
  await p.unmount();
});

test('a Form says "Saving…" with its button held while its host still sends, then "Saved."', async () => {
  const form = { id: 'f', component: 'Form', submitAction: 'save', submitLabel: 'Save', fields: [{ name: 'comment', label: 'Comment' }] };
  const p = await host(envelope('fm', [form]));
  await click(byText(p.container, 'button', 'Save'));
  assert.equal(p.heard.length, 1);
  await p.push([outcome('fm', 'f', { state: 'sending', n: 1 })]);
  assert.equal(p.container.querySelector('[data-component="Form"] [role="status"]')?.textContent, 'Saving…');
  assert.equal(p.container.querySelector('[data-component="Form"] [role="alert"]'), null);
  const save = byText(p.container, 'button', 'Save');
  assert.equal(save.disabled, true);
  assert.equal(save.getAttribute('aria-busy'), 'true');
  await React.act(async () => { p.container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
  assert.equal(p.heard.length, 1, 'no second submit, even by Enter');
  await p.push([outcome('fm', 'f', { state: 'saved', n: 2 })]);
  assert.equal(p.container.querySelector('[data-component="Form"] [role="status"]')?.textContent, 'Saved.');
  assert.equal(byText(p.container, 'button', 'Save').disabled, false);
  await p.unmount();
});

test('a Toolbar says "Sending…" and holds the pressed button while its host still sends, then "Done."', async () => {
  const toolbar = { id: 'actions', component: 'Toolbar', title: 'Actions', actions: [{ label: 'Approve', action: 'approve' }, { label: 'Delete', action: 'delete' }] };
  const p = await host(envelope('tb', [toolbar], { rows: [{ _key: 'C1' }] }));
  await click(byText(p.container, 'button', 'Approve'));
  // the page's optimistic row ends the press's own wait; the host's "sending" holds the button on
  await p.push([outcome('tb', 'actions', { state: 'sending', n: 1 }), { version: '1.0', updateDataModel: { surfaceId: 'tb', path: '/rows', value: [{ _key: 'C1', _pending: true }] } }]);
  assert.equal(p.container.querySelector('[data-component="Toolbar"] [role="status"]')?.textContent, 'Sending…');
  assert.equal(byText(p.container, 'button', 'Approve').disabled, true, 'the pressed button waits');
  assert.equal(byText(p.container, 'button', 'Delete').disabled, false, 'the others stay free');
  await p.push([outcome('tb', 'actions', { state: 'saved', n: 2 })]);
  assert.equal(p.container.querySelector('[data-component="Toolbar"] [role="status"]')?.textContent, 'Done.');
  assert.equal(byText(p.container, 'button', 'Approve').disabled, false);
  await p.unmount();
});
