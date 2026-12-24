/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// agentspaces-work/Stepper: a guided intake of steps (the tabs pattern, with a progress meter). A step holds fields
// (agentspaces-viz's field specs) or one child component, and shows by its visibleWhen over the values so far. Next checks
// the step's visible fields first and stays, with each error beside its field and the focus on the first; Back keeps
// what was written. The last step submits: submitAction with {values}. With draft, the values so far are kept in the
// browser (under the surface and the component) and come back on the next visit, until a submit that lands clears them.
// A step a person has not reached is not yet a tab they can open. A submit waits for its answer: the host writes what
// came of it at /form/<id>/_outcome. Landed, it says so and clears the draft and the values; held for an approval, it
// says that and clears the draft; refused, it says why, shows each field's error beside it on its step and keeps
// everything written; still sending (the host sends it again by itself), it says "Sending…" and waits on, the submit
// held. A host that answers nothing within SUBMIT_WAIT_MS of its last word leaves the draft kept and says so.
// With schemaRef, each step's fields take their labels, help, options, rules and kind from the data card's JSON Schema at
// /_schemas/<iri>, as a Form's do: a markdown field draws with the rich editor.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { define, useData } from '../../renderer/implementation';
import { outcomeLine, useOutcome } from '../../viz/outcome';
import type { StepperProps } from '../../generated/props';
import { FieldInput, checkAll, fieldOf, fieldsFromSchema, schemaPath, visible, type Field } from '../../viz/fields';

type Step = { id: string; title: string; help?: string; fields: Field[]; child?: string; visibleWhen?: Field['visibleWhen'] };

const draftKey = (surface: string, id: string) => `as-draft:${surface}:${id}`;
/** How long a submit waits for its host's answer before it says none came (and keeps the draft). */
export const SUBMIT_WAIT_MS = 15_000;
const NO_ANSWER = 'Sent. The application has not answered yet, so your answers are kept here; check the list before you send them again.';

export const Stepper = define<StepperProps>('Stepper', ({ props, ctx }) => {
  const base = typeof props.values === 'string' && props.values.startsWith('/') ? props.values.replace(/\/+$/, '') : `/form/${props.id}`;
  const values = useData<Record<string, unknown>>(ctx, base) ?? {};
  const schemaRef = typeof props.schemaRef === 'string' ? props.schemaRef : '';
  const schema = useData<unknown>(ctx, schemaRef ? schemaPath(schemaRef) : undefined);
  const fromSchema = useMemo(() => fieldsFromSchema(schema), [schema]);
  const all: Step[] = useMemo(() => (Array.isArray(props.steps) ? props.steps : []).filter(s => s && s.id && s.title).map(s => ({
    id: s.id, title: s.title, help: s.help, child: s.child, visibleWhen: s.visibleWhen as Field['visibleWhen'],
    fields: (Array.isArray(s.fields) ? s.fields : []).map(f => fieldOf(f, fromSchema.get(typeof f === 'string' ? f : (f as { name?: string } | null)?.name ?? ''))).filter((f): f is Field => !!f),
  })), [props.steps, fromSchema]);
  const steps = all.filter(s => visible(s, values));
  const [at, setAt] = useState(0);
  const [reached, setReached] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [said, setSaid] = useState<{ text: string; alert: boolean } | null>(null);
  const [sentAt, setSentAt] = useState<number | null>(null);
  const outcome = useOutcome(ctx, props.id);
  const provided = useData<Record<string, string>>(ctx, `/form/${props.id}/_errors`);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const panel = useRef<HTMLDivElement | null>(null);
  const key = draftKey(ctx.surfaceId, props.id);
  // a draft comes back once, before the person writes anything
  useEffect(() => {
    if (!props.draft) return;
    try {
      const kept = JSON.parse(localStorage.getItem(key) ?? 'null') as Record<string, unknown> | null;
      // the host's notes beside the values (_outcome, _errors) are never part of a draft
      if (kept && typeof kept === 'object') for (const [k, v] of Object.entries(kept)) if (!k.startsWith('_') && values[k] === undefined) ctx.set(`${base}/${k}`, v);
    } catch { /* no storage: no draft */ }
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const i = Math.min(at, Math.max(0, steps.length - 1));
  const step = steps[i];
  const last = i === steps.length - 1;
  const change = (f: Field, v: unknown) => {
    ctx.set(`${base}/${f.name}`, v);
    if (errors[f.name]) setErrors(e => { const n = { ...e }; delete n[f.name]; return n; });
    if (provided?.[f.name]) ctx.set(`/form/${props.id}/_errors/${f.name}`, undefined);
    if (props.draft) { try { localStorage.setItem(key, JSON.stringify(Object.fromEntries(Object.entries({ ...values, [f.name]: v }).filter(([k]) => !k.startsWith('_'))))); } catch { /* the draft lasts the page */ } }
  };
  const gate = () => {
    const e = step ? checkAll(step.fields, values) : {};
    setErrors(e);
    const names = Object.keys(e);
    if (names.length) {
      setSaid({ text: `${names.length === 1 ? 'One field needs' : names.length + ' fields need'} attention before you go on.`, alert: true });
      panel.current?.querySelector<HTMLElement>(`[name="${CSS.escape(names[0])}"]`)?.focus();
      return false;
    }
    setSaid(null);
    return true;
  };
  const go = (to: number) => { setAt(to); setReached(r => Math.max(r, to)); setTimeout(() => tabs.current[to]?.focus(), 0); };
  const next = () => { if (gate()) go(i + 1); };
  const dropDraft = () => { if (props.draft) { try { localStorage.removeItem(key); } catch { /* nothing kept */ } } };
  const submit = () => {
    if (sentAt !== null || !gate()) return;
    const shown = steps.flatMap(s => s.fields).filter(f => visible(f, values) && values[f.name] !== undefined);
    setSentAt(outcome?.n ?? 0);
    setSaid({ text: 'Sending…', alert: false });
    ctx.dispatch(props.submitAction, { values: Object.fromEntries(shown.map(f => [f.name, values[f.name]])) });
  };
  // the answer to this submit: the host's outcome newer than the one before it
  const answer = sentAt !== null && outcome && outcome.n > sentAt ? outcome : undefined;
  useEffect(() => {
    if (!answer) return;
    // still sending: wait on for the answer after this one, the submit held
    if (answer.state === 'sending') { setSentAt(answer.n); setSaid(outcomeLine(answer, '')); return; }
    setSentAt(null);
    if (answer.state === 'saved' || answer.state === 'awaiting') {
      dropDraft();
      if (answer.state === 'saved') {
        // a new record starts empty, on the first step
        for (const f of all.flatMap(s => s.fields)) if (values[f.name] !== undefined) ctx.set(`${base}/${f.name}`, undefined);
        setAt(0); setReached(0); setErrors({});
      }
      setSaid({ text: answer.state === 'saved' ? 'Submitted.' : outcomeLine(answer, 'Submitted.').text, alert: false });
      return;
    }
    const line = outcomeLine(answer, 'Submitted.');
    setSaid({ text: answer.state === 'refused' ? `Not submitted: ${line.text}` : line.text, alert: answer.state === 'refused' });
  }, [answer?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  // a refusal's field errors: each beside its field, on the first step that holds one
  useEffect(() => {
    const names = Object.keys(provided ?? {}).filter(n => typeof provided?.[n] === 'string' && provided[n]);
    if (!names.length) return;
    setErrors(e => ({ ...e, ...Object.fromEntries(names.map(n => [n, provided![n]])) }));
    const first = steps.findIndex(s => s.fields.some(f => names.includes(f.name)));
    if (first >= 0 && first !== i) { setReached(r => Math.max(r, first)); setAt(first); }
  }, [JSON.stringify(provided ?? {})]); // eslint-disable-line react-hooks/exhaustive-deps
  // a host that writes no outcome: after the wait, say it went with no answer, and keep the draft
  useEffect(() => {
    if (sentAt === null) return;
    const t = setTimeout(() => { setSentAt(null); setSaid({ text: NO_ANSWER, alert: false }); }, SUBMIT_WAIT_MS);
    return () => clearTimeout(t);
  }, [sentAt]);
  const onTabKey = (e: KeyboardEvent, k: number) => {
    const step2 = ({ ArrowRight: 1, ArrowLeft: -1 } as Record<string, number>)[e.key];
    const open = (n: number) => { if (n >= 0 && n <= reached && n < steps.length) { e.preventDefault(); go(n); } };
    if (step2) open(k + step2);
    else if (e.key === 'Home') open(0);
    else if (e.key === 'End') open(Math.min(reached, steps.length - 1));
  };
  if (!step) return <div className="bma-empty" data-component="Stepper">This stepper has no step yet.</div>;
  const share = steps.length > 1 ? i / (steps.length - 1) : 1;
  return (
    <div className="as-stepper" data-component="Stepper">
      {props.title ? <h3 className="as-stepper-title">{props.title}</h3> : null}
      <div className="as-stepper-progress" role="progressbar" aria-label="Progress" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={i + 1} aria-valuetext={`Step ${i + 1} of ${steps.length}: ${step.title}`}>
        <span style={{ width: `${(share * 100).toFixed(0)}%` }} />
      </div>
      <div role="tablist" className="as-stepper-steps" aria-label={props.title || 'Steps'}>
        {steps.map((s, k) => (
          <button key={s.id} ref={b => { tabs.current[k] = b; }} type="button" role="tab" id={`${ctx.surfaceId}-${props.id}-tab-${s.id}`} aria-selected={k === i}
            aria-controls={`${ctx.surfaceId}-${props.id}-panel`} tabIndex={k === i ? 0 : -1} disabled={k > reached} className={'as-step' + (k === i ? ' current' : k < i ? ' done' : '')}
            onClick={() => go(k)} onKeyDown={e => onTabKey(e, k)}>
            <span className="as-step-num" aria-hidden="true">{k < i ? '✓' : k + 1}</span>{s.title}
          </button>
        ))}
      </div>
      <div ref={panel} id={`${ctx.surfaceId}-${props.id}-panel`} role="tabpanel" aria-labelledby={`${ctx.surfaceId}-${props.id}-tab-${step.id}`} className="as-stepper-panel">
        {step.help ? <p className="as-field-help">{step.help}</p> : null}
        {said ? <p className={said.alert ? 'as-form-summary' : 'bma-muted'} role={said.alert ? 'alert' : 'status'}>{said.text}</p> : null}
        {step.child ? ctx.child(step.child) : null}
        <div className="as-form-grid as-form-cols-1">
          {step.fields.filter(f => visible(f, values)).map(f => <FieldInput key={f.name} field={f} value={values[f.name]} error={errors[f.name]} onChange={v => change(f, v)} ctx={ctx} idPrefix={`${ctx.surfaceId}-${props.id}`} />)}
        </div>
        <div className="as-form-actions">
          <button type="button" className="bma-btn" disabled={i === 0} onClick={() => go(i - 1)}>Back</button>
          {last ? <button type="button" className="bma-btn primary" onClick={submit} disabled={sentAt !== null} aria-busy={sentAt !== null || undefined}>{props.submitLabel || 'Submit'}</button>
            : <button type="button" className="bma-btn primary" onClick={next}>Next</button>}
        </div>
      </div>
    </div>
  );
}, [], [], { steps: ['child'] });
