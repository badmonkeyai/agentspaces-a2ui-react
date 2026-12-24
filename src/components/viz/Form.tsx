/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// agentspaces-viz/Form (v2): fields of eighteen input types (../../viz/fields) in titled sections of one to three columns,
// with labels, help, options and rules from a data card's JSON Schema at /_schemas/<iri> (schemaRef), or from a fragment
// of the data catalog under /fragments/<iri>/fields (the first form), or as the design writes them. A field shows by its
// visibleWhen; the rules are checked as a person submits, each error beside its field, a summary named at the top, and
// the focus on the first field in error. A provider's refusal ({field: message} at the errors path) shows the same way,
// and an error clears as the person edits its field. Values live under /form/<id> (or values); a valid submit
// dispatches submitAction with {values} of the fields that show (and the schema's IRI or the fragment's). A form over a
// record (values naming a row that carries its _key and _rev, as a Board's or a Calendar's rows do) sends those two at
// the top level too, so the action names the record it edits and the revision the person saw. A host that answers the
// submit writes what came of it at /form/<id>/_outcome ({state, message, n}): the form then says it was saved, or why
// not, or that it waits for an approval, and a refusal's field errors at /form/<id>/_errors show beside their fields
// wherever the values live. A section whose fields all hide by their visibleWhen is not drawn.
// A form over a record its host writes (values outside /form/<id>) keeps the person's edits in a draft at /form/<id>, over
// the record: a live update of the record never overwrites what the person typed, and the submit sends the record's
// _key and the _rev it had when the editing began, so a change by someone else meanwhile is refused as a stale revision
// rather than overwritten. The draft is the record's alone (a selection of another record shows that record), it clears
// when the submit is saved, and after a refusal the next submit is over the record as it is now.
import { useEffect, useMemo, useRef, useState } from 'react';
import { define, useData } from '../../renderer/implementation';
import type { FormProps } from '../../generated/props';
import { FieldInput, checkAll, fieldOf, fieldsFromSchema, schemaPath, visible, type Field } from '../../viz/fields';
import { outcomeLine, useOutcome, type Outcome } from '../../viz/outcome';

type Section = { title?: string; help?: string; columns?: number; fields: Field[] };

export const Form = define<FormProps>('Form', ({ props, ctx }) => {
  const fragment = typeof props.fragment === 'string' ? props.fragment : '';
  const schemaRef = typeof props.schemaRef === 'string' ? props.schemaRef : '';
  const declared = useData<Array<{ name: string; type?: string; required?: boolean; label?: string }>>(ctx, fragment ? `/fragments/${fragment.replace(/~/g, '~0').replace(/\//g, '~1')}/fields` : undefined);
  const schema = useData<unknown>(ctx, schemaRef ? schemaPath(schemaRef) : undefined);
  const base = typeof props.values === 'string' && props.values.startsWith('/') ? props.values.replace(/\/+$/, '') : `/form/${props.id}`;
  const errorsAt = typeof props.errors === 'string' && props.errors.startsWith('/') ? props.errors.replace(/\/+$/, '') : `${base}/_errors`;
  const record = useData<Record<string, unknown>>(ctx, base) ?? {};
  // the draft over a record the host writes: the person's edits at /form/<id>, and _base, the record's key and revision
  // when the editing began
  const own = `/form/${props.id}`;
  const overlay = base !== own && !base.startsWith(own + '/');
  const kept = useData<Record<string, unknown>>(ctx, overlay ? own : undefined);
  const recordKey = typeof record._key === 'string' || typeof record._key === 'number' ? String(record._key) : '';
  const began = kept?._base as { key?: string; rev?: unknown } | undefined;
  const drafting = overlay && !!began && began.key === recordKey;
  const draft = drafting ? Object.fromEntries(Object.entries(kept ?? {}).filter(([k]) => !k.startsWith('_'))) : {};
  const values: Record<string, unknown> = drafting ? { ...record, ...draft } : record;
  const dropDraft = () => { for (const k of Object.keys(kept ?? {})) if (!k.startsWith('_')) ctx.set(`${own}/${k}`, undefined); ctx.set(`${own}/_base`, undefined); };
  const atValues = useData<Record<string, string>>(ctx, errorsAt);
  // a host writes a refusal's field errors under the form's id, whatever its values path (a dossier's /record/0)
  const ownErrors = `/form/${props.id}/_errors`;
  const atId = useData<Record<string, string>>(ctx, ownErrors !== errorsAt ? ownErrors : undefined);
  const provided: Record<string, string> = { ...(atId ?? {}), ...(atValues ?? {}) };
  const [local, setLocal] = useState<Record<string, string>>({});
  const outcome = useOutcome(ctx, props.id);
  const [sentAt, setSentAt] = useState<number | null>(null);
  const answer: Outcome | undefined = sentAt !== null && outcome && outcome.n > sentAt ? outcome : undefined;
  const [summary, setSummary] = useState('');
  const box = useRef<HTMLFormElement | null>(null);
  const fromSchema = useMemo(() => fieldsFromSchema(schema), [schema]);
  const sections: Section[] = useMemo(() => {
    const fromFragment = new Map((Array.isArray(declared) ? declared : []).map(d => [d.name, fieldOf({ ...d, type: d.type === 'integer' ? 'number' : d.type })!]));
    const known = (spec: unknown) => {
      const name = typeof spec === 'string' ? spec : (spec as { name?: string } | null)?.name ?? '';
      return fieldOf(spec, fromSchema.get(name) ?? fromFragment.get(name));
    };
    const list = (specs: unknown) => (Array.isArray(specs) ? specs.map(known).filter((f): f is Field => !!f) : []);
    if (Array.isArray(props.sections) && props.sections.length) {
      return props.sections.map(s => ({ title: s.title, help: s.help, columns: s.columns, fields: list(s.fields) }));
    }
    if (Array.isArray(props.fields) && props.fields.length) return [{ fields: list(props.fields) }];
    if (fromSchema.size) return [{ fields: [...fromSchema.values()] }];
    return [{ fields: [...fromFragment.values()] }];
  }, [props.sections, props.fields, fromSchema, declared]);
  const all = sections.flatMap(s => s.fields);
  const errorOf = (name: string) => local[name] || (typeof provided[name] === 'string' ? provided[name] : '');
  const change = (f: Field, v: unknown) => {
    if (overlay && !drafting) { dropDraft(); ctx.set(`${own}/_base`, { key: recordKey, rev: record._rev }); }
    ctx.set(`${overlay ? own : base}/${f.name}`, v);
    // an error clears as the person edits its field, the provider's too
    if (local[f.name]) setLocal(l => { const n = { ...l }; delete n[f.name]; return n; });
    if (atValues?.[f.name]) ctx.set(`${errorsAt}/${f.name}`, undefined);
    if (atId?.[f.name]) ctx.set(`${ownErrors}/${f.name}`, undefined);
  };
  // the host still sends the last submit (it sends it again by itself): "Saving…", and no second submit
  const sending = answer?.state === 'sending';
  const submit = (e: { preventDefault(): void }) => {
    e.preventDefault();
    if (sending) return;
    const errors = checkAll(all, values);
    setLocal(errors);
    const names = Object.keys(errors);
    if (names.length) {
      setSummary(`${names.length === 1 ? 'One field needs' : names.length + ' fields need'} attention: ${names.map(n => all.find(f => f.name === n)?.label ?? n).join(', ')}.`);
      box.current?.querySelector<HTMLElement>(`[name="${CSS.escape(names[0])}"]`)?.focus();
      return;
    }
    setSummary('');
    const shown = Object.fromEntries(all.filter(f => visible(f, values) && values[f.name] !== undefined).map(f => [f.name, values[f.name]]));
    // the record's revision when the editing began, not the newest a live update brought
    const revs: Record<string, unknown> = { _key: record._key, _rev: drafting ? began!.rev : record._rev };
    const which = Object.fromEntries((['_key', '_rev'] as const).filter(k => typeof revs[k] === 'string' || typeof revs[k] === 'number').map(k => [k, revs[k]]));
    setSentAt(outcome?.n ?? 0);
    ctx.dispatch(props.submitAction, { values: shown, ...which, ...(fragment ? { fragment } : {}), ...(schemaRef ? { schemaRef } : {}) });
  };
  // saved: the record the host writes holds the edits, so the draft goes; refused: the record shown is the one the next
  // submit is over (a stale revision's current record), and the edits stay
  useEffect(() => {
    if (!answer || !overlay || !drafting) return;
    if (answer.state === 'saved') dropDraft();
    else if (answer.state === 'refused' && began && began.rev !== record._rev) ctx.set(`${own}/_base`, { key: recordKey, rev: record._rev });
  }, [answer?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  const said = answer ? outcomeLine(sending ? { ...answer, message: answer.message ?? 'Saving…' } : answer, 'Saved.') : undefined;
  const named = fragment ? fragment.split(/[#/]/).pop() : '';
  if (!all.length) return <div className="bma-empty" data-component="Form">{named ? `The fragment ${named} names no field yet.` : 'This form names no field yet.'}</div>;
  return (
    <form ref={box} className="bma-form as-form" data-component="Form" onSubmit={submit} noValidate>
      {named ? <div className="bma-muted bma-small">{named}</div> : null}
      {summary ? <p className="as-form-summary" role="alert">{summary}</p> : null}
      {sections.map((s, i) => {
        const shown = s.fields.filter(f => visible(f, values));
        // a section whose every field hides by its visibleWhen is not drawn: an empty box says nothing
        if (!shown.length && s.fields.length) return null;
        const body = <div className={'as-form-grid as-form-cols-' + (s.columns === 2 || s.columns === 3 ? s.columns : 1)}>
          {shown.map(f => <FieldInput key={f.name} field={f} value={values[f.name]} error={errorOf(f.name)} onChange={v => change(f, v)} ctx={ctx} idPrefix={`${ctx.surfaceId}-${props.id}`} />)}
        </div>;
        return s.title ? <fieldset key={i} className="as-form-section"><legend>{s.title}</legend>{s.help ? <p className="as-field-help">{s.help}</p> : null}{body}</fieldset> : <div key={i}>{body}</div>;
      })}
      <div className="as-form-actions">
        <button type="submit" className="bma-btn primary" disabled={sending} aria-busy={sending || undefined}>{props.submitLabel || props.submitAction}</button>
        {props.cancelAction ? <button type="button" className="bma-btn" onClick={() => ctx.dispatch(props.cancelAction, {})}>{props.cancelLabel || 'Cancel'}</button> : null}
        {said ? <span className={said.alert ? 'as-form-summary as-outcome' : 'as-outcome bma-muted'} role={said.alert ? 'alert' : 'status'}>{said.text}</span> : null}
      </div>
    </form>
  );
});
