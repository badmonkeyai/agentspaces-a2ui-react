/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The fields of a form and of a stepper's steps: eighteen input types on the native controls, each with its label,
// help and error tied to it (aria-describedby, aria-invalid), the rules a field carries checked as a person types or
// submits, visibleWhen branching, and the fields a data card's JSON Schema gives (labels, help, options, rules).
// A file field hands the file to the page's uploader and keeps {root, name, mime, size}. Nothing here runs a value as
// code or places it as markup.
import { Suspense, useId, useState, type ComponentType, type ReactNode } from 'react';
import type { Ctx } from '../renderer/implementation';
import type { RichEditorProps } from '../generated/props';

export const FIELD_TYPES = ['text', 'textarea', 'number', 'currency', 'email', 'url', 'select', 'multiselect', 'radio', 'checkbox', 'switch', 'date', 'datetime', 'time', 'slider', 'rating', 'file', 'geopoint'] as const;
export type FieldType = typeof FIELD_TYPES[number];
export interface Option { value: string; label: string }
export interface Field {
  name: string; type: FieldType; label: string; help?: string; required?: boolean; placeholder?: string; options: Option[];
  min?: number; max?: number; step?: number; pattern?: string; currency?: string; accept?: string;
  visibleWhen?: { field: string; eq?: unknown; in?: unknown[] };
  /**
   * The field holds CommonMark: its data card's schema says contentMediaType text/markdown. A text area field of it draws
   * with the rich editor's toolbar, preview and counts, and stays a field of its form. The renderer's own mark, never a
   * catalog type: a design writes the field as a textarea (or by name) and the schema says the rest.
   */
  markdown?: boolean;
}
/** A stored file: where its bytes are on the content swarm, and what it is. */
export interface StoredFile { root: string; name: string; mime: string; size: number }

const isType = (t: unknown): t is FieldType => typeof t === 'string' && (FIELD_TYPES as readonly string[]).includes(t);
const words = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/^./, c => c.toUpperCase());

/** A field from a design's spec (a name, or an object), filled in from the schema's field of the same name. */
export function fieldOf(spec: unknown, fromSchema?: Field): Field | undefined {
  const s = typeof spec === 'string' ? { name: spec } : spec && typeof spec === 'object' ? spec as Record<string, unknown> : undefined;
  const name = typeof s?.name === 'string' ? s.name : '';
  if (!name) return undefined;
  // a bare name with nothing known of it reads as it is written (the first form's fields), a spec's name in words
  const base: Field = fromSchema ?? { name, type: 'text', label: typeof spec === 'string' ? name : words(name), options: [] };
  const opts = Array.isArray(s?.options) ? (s!.options as unknown[]).map(o => (typeof o === 'string' ? { value: o, label: o } : o && typeof o === 'object' && typeof (o as Option).value === 'string'
    ? { value: (o as Option).value, label: typeof (o as Option).label === 'string' ? (o as Option).label : (o as Option).value } : undefined)).filter((o): o is Option => !!o) : undefined;
  const num = (k: string) => (typeof s?.[k] === 'number' ? s[k] as number : (base as unknown as Record<string, number | undefined>)[k]);
  const str = (k: string) => (typeof s?.[k] === 'string' ? s[k] as string : (base as unknown as Record<string, string | undefined>)[k]);
  return {
    name, type: isType(s?.type) ? s!.type as FieldType : base.type, label: str('label') ?? base.label, help: str('help'), placeholder: str('placeholder'),
    required: typeof s?.required === 'boolean' ? s.required as boolean : base.required, options: opts ?? base.options,
    min: num('min'), max: num('max'), step: num('step'), pattern: str('pattern'), currency: str('currency'), accept: str('accept'),
    visibleWhen: s?.visibleWhen && typeof s.visibleWhen === 'object' ? s.visibleWhen as Field['visibleWhen'] : base.visibleWhen,
    // a markdown field of the schema stays one where the spec draws it as a text area, or names no type
    ...(base.markdown && (!isType(s?.type) || s!.type === 'textarea') ? { markdown: true } : {}),
  };
}

/**
 * A datetime field's value as it is stored: the instant the person's local date and time name, in UTC, as RFC 3339
 * ("2026-12-18T15:00:00Z"); empty stays empty, and a value that is no date is kept as typed for the checks to judge. A
 * value with no zone is not an RFC 3339 date-time (D20's value rule), so an index could not order it (the A2UI Remix
 * study fixes, 2026-12-15).
 */
export function instantOfLocal(local: string): string {
  if (!local) return '';
  const t = new Date(local).getTime();
  return Number.isFinite(t) ? new Date(t).toISOString().replace(/\.\d{3}Z$/, 'Z') : local;
}

/** A stored instant as a datetime-local input shows it, in the viewer's time zone; a value with no zone as it is. */
export function localOfInstant(value: string): string {
  if (!value) return '';
  if (!/(Z|[+-]\d\d:?\d\d)$/.test(value)) return value.slice(0, 16);
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return value.slice(0, 16);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** The fields a JSON Schema 2020-12 object gives, by name: title, description, enum, format, bounds, pattern, required. */
export function fieldsFromSchema(schema: unknown): Map<string, Field> {
  const out = new Map<string, Field>();
  const s = schema && typeof schema === 'object' ? schema as { properties?: Record<string, Record<string, unknown>>; required?: unknown } : undefined;
  const required = new Set(Array.isArray(s?.required) ? s!.required as string[] : []);
  for (const [name, p] of Object.entries(s?.properties ?? {})) {
    if (!p || typeof p !== 'object') continue;
    const t = Array.isArray(p.type) ? (p.type as string[]).find(x => x !== 'null') : p.type;
    const items = p.items && typeof p.items === 'object' ? p.items as Record<string, unknown> : undefined;
    const choices = Array.isArray(p.enum) ? p.enum : Array.isArray(items?.enum) ? items!.enum as unknown[] : undefined;
    let type: FieldType = 'text';
    if (t === 'array' && choices) type = 'multiselect';
    else if (choices) type = 'select';
    else if (t === 'boolean') type = 'checkbox';
    else if (t === 'number' || t === 'integer') type = 'number';
    else if (p.format === 'date') type = 'date';
    else if (p.format === 'date-time') type = 'datetime';
    else if (p.format === 'time') type = 'time';
    else if (p.format === 'email') type = 'email';
    else if (p.format === 'uri') type = 'url';
    else if (typeof p.maxLength === 'number' && p.maxLength > 200) type = 'textarea';
    const markdown = t === 'string' && p.contentMediaType === 'text/markdown' && !choices;
    if (markdown) type = 'textarea';
    out.set(name, {
      ...(markdown ? { markdown: true } : {}),
      name, type, label: typeof p.title === 'string' ? p.title : words(name), help: typeof p.description === 'string' ? p.description : undefined, required: required.has(name),
      options: (choices ?? []).map(v => ({ value: String(v), label: String(v) })),
      min: typeof p.minimum === 'number' ? p.minimum : undefined, max: typeof p.maximum === 'number' ? p.maximum : undefined,
      pattern: typeof p.pattern === 'string' ? p.pattern : undefined,
    });
  }
  return out;
}

/** The data model pointer of a data card's schema: /_schemas/<iri>, the IRI escaped as one pointer step. */
export const schemaPath = (iri: string) => '/_schemas/' + iri.replace(/~/g, '~0').replace(/\//g, '~1');

/** Whether a field shows, by its visibleWhen and the values so far. */
export function visible(f: Pick<Field, 'visibleWhen'>, values: Record<string, unknown>): boolean {
  const w = f.visibleWhen;
  if (!w || !w.field) return true;
  const v = values[w.field];
  if (Array.isArray(w.in)) return w.in.some(x => String(x) === String(v));
  if ('eq' in w) return String(w.eq) === String(v ?? '');
  return v !== undefined && v !== null && v !== '' && v !== false;
}

const empty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
/** A required checkbox or switch is only answered when it is on: unticked (false) is as empty as never ticked. */
const unanswered = (f: Pick<Field, 'type'>, v: unknown) => empty(v) || ((f.type === 'checkbox' || f.type === 'switch') && v === false);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** What is wrong with a field's value, in words; empty when it is fine. */
export function checkField(f: Field, v: unknown): string {
  if (unanswered(f, v)) return f.required ? `${f.label} is required.` : '';
  if (f.type === 'number' || f.type === 'currency' || f.type === 'slider' || f.type === 'rating') {
    const n = Number(v);
    if (!Number.isFinite(n)) return `${f.label} is a number.`;
    if (f.min !== undefined && n < f.min) return `${f.label} is at least ${f.min}.`;
    if (f.max !== undefined && n > f.max) return `${f.label} is at most ${f.max}.`;
  }
  if (f.type === 'email' && !EMAIL.test(String(v))) return `${f.label} is an email address.`;
  if (f.type === 'url' && !/^https?:\/\/\S+$/.test(String(v))) return `${f.label} is a web address starting http:// or https://.`;
  if (f.pattern && typeof v === 'string') {
    try { if (!new RegExp('^(?:' + f.pattern + ')$', 'u').test(v)) return `${f.label} does not have the expected form.`; } catch { /* a pattern that does not compile checks nothing */ }
  }
  return '';
}

/** The errors of the visible fields, by name. */
export function checkAll(fields: readonly Field[], values: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of fields) if (visible(f, values)) { const e = checkField(f, values[f.name]); if (e) out[f.name] = e; }
  return out;
}

/** A stored file from the upload door's answer (its JSON names the root), and the file. */
export function storedFile(file: File, body: string): StoredFile | undefined {
  try {
    const j = JSON.parse(body) as Record<string, unknown>;
    const root = typeof j.root === 'string' ? j.root : typeof (j.file as Record<string, unknown> | undefined)?.root === 'string' ? (j.file as Record<string, string>).root : '';
    return root ? { root, name: file.name, mime: file.type || 'application/octet-stream', size: file.size } : undefined;
  } catch { return undefined; }
}

/** The rich editor's body as a markdown field draws it: the props of a RichEditor, the field's text and its changes. */
export type RichEditorBodyType = ComponentType<{ props: RichEditorProps; ctx: Ctx;
  field?: { name: string; text: string; onText(t: string): void; inputId: string; describedBy?: string; invalid?: boolean; required?: boolean } }>;
let richBody: RichEditorBodyType | undefined;
/**
 * The rich editor's body for markdown fields, which the work entry registers as it loads: its RichEditor's body, a chunk
 * of the work entry loaded on first use, so the page holds one build of the editor. A page without the work entry draws
 * a markdown field as a plain text area.
 */
export function registerRichEditorBody(body: RichEditorBodyType): void { richBody = body; }

/** One field: its label, its control, its help and its error, tied together for assistive technology. */
export function FieldInput({ field: f, value, error, onChange, ctx, idPrefix }: { field: Field; value: unknown; error?: string; onChange(v: unknown): void; ctx: Ctx; idPrefix?: string }) {
  const auto = useId();
  const id = (idPrefix ?? auto) + '-' + f.name;
  const help = f.help ? id + '-help' : undefined;
  const err = error ? id + '-error' : undefined;
  const describedBy = [help, err].filter(Boolean).join(' ') || undefined;
  const [busy, setBusy] = useState('');
  const common = { id, name: f.name, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy, required: f.required || undefined } as const;
  const text = value === undefined || value === null ? '' : String(value);
  // a markdown field draws the rich editor the work entry registered, else a plain text area
  const RichBody = f.markdown ? richBody : undefined;
  let control: ReactNode;
  switch (f.type) {
    case 'textarea':
      control = RichBody
        ? <Suspense fallback={<textarea {...common} rows={8} value={text} readOnly aria-busy="true" />}>
            <RichBody props={{ id: f.name, component: 'RichEditor', value: '/', label: f.label, rows: 8, placeholder: f.placeholder }} ctx={ctx}
              field={{ name: f.name, text, onText: onChange, inputId: id, describedBy, invalid: !!error, required: f.required }} />
          </Suspense>
        : <textarea {...common} rows={f.markdown ? 8 : 4} placeholder={f.placeholder} value={text} onChange={e => onChange(e.target.value)} />;
      break;
    case 'number': case 'currency':
      control = <span className="as-field-number">{f.type === 'currency' ? <span className="as-field-currency" aria-hidden="true">{f.currency ?? ''}</span> : null}
        <input {...common} type="number" inputMode="decimal" min={f.min} max={f.max} step={f.step ?? (f.type === 'currency' ? 0.01 : undefined)} placeholder={f.placeholder} value={text}
          onChange={e => onChange(e.target.value === '' ? '' : Number(e.target.value))} /></span>;
      break;
    case 'email': case 'url': case 'date': case 'time':
      control = <input {...common} type={f.type} placeholder={f.placeholder} value={text} onChange={e => onChange(e.target.value)} />; break;
    case 'datetime': control = <input {...common} type="datetime-local" value={localOfInstant(text)} onChange={e => onChange(instantOfLocal(e.target.value))} />; break;
    case 'select':
      control = <select {...common} value={text} onChange={e => onChange(e.target.value)}><option value="">Choose…</option>{f.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>; break;
    case 'multiselect': {
      const list = Array.isArray(value) ? value.map(String) : [];
      control = <select {...common} multiple value={list} onChange={e => onChange([...e.target.selectedOptions].map(o => o.value))}>{f.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>; break;
    }
    case 'radio': case 'rating': {
      const opts = f.type === 'rating' ? Array.from({ length: Math.max(1, Math.min(10, f.max ?? 5)) }, (_, i) => ({ value: String(i + 1), label: String(i + 1) })) : f.options;
      return (
        <fieldset className="as-field as-field-group" aria-describedby={describedBy} aria-invalid={error ? true : undefined}>
          <legend>{f.label}{f.required ? <span aria-hidden="true"> *</span> : null}</legend>
          <div className={f.type === 'rating' ? 'as-field-rating' : 'as-field-options'}>
            {opts.map(o => <label key={o.value}><input type="radio" name={id} value={o.value} checked={text === o.value} required={f.required || undefined}
              onChange={() => onChange(f.type === 'rating' ? Number(o.value) : o.value)} />{f.type === 'rating' ? <span>{o.label}<span className="as-visually-hidden"> of {opts.length}</span></span> : o.label}</label>)}
          </div>
          {help ? <span id={help} className="as-field-help">{f.help}</span> : null}
          {err ? <span id={err} className="as-field-error">{error}</span> : null}
        </fieldset>
      );
    }
    case 'checkbox': case 'switch':
      return (
        <div className="as-field as-field-check">
          <label htmlFor={id}><input {...common} type="checkbox" role={f.type === 'switch' ? 'switch' : undefined} checked={value === true} onChange={e => onChange(e.target.checked)} />{f.label}</label>
          {help ? <span id={help} className="as-field-help">{f.help}</span> : null}
          {err ? <span id={err} className="as-field-error">{error}</span> : null}
        </div>
      );
    case 'slider':
      control = <span className="as-field-slider"><input {...common} type="range" min={f.min ?? 0} max={f.max ?? 100} step={f.step ?? 1} value={text || String(f.min ?? 0)} onChange={e => onChange(Number(e.target.value))} />
        <output htmlFor={id}>{text || String(f.min ?? 0)}</output></span>; break;
    case 'file': {
      const stored = value && typeof value === 'object' && typeof (value as StoredFile).root === 'string' ? value as StoredFile : undefined;
      control = <span className="as-field-file"><input {...common} required={f.required && !stored ? true : undefined} type="file" accept={f.accept} onChange={async e => {
        const file = e.target.files?.[0];
        if (!file) return;
        setBusy('Uploading ' + file.name + '…');
        try {
          const answer = await ctx.upload(file, { onProgress: p => setBusy(`Uploading ${file.name}: ${Math.round(p * 100)}%`) });
          if (!answer) { setBusy('This page takes no files.'); return; }
          const kept = answer.status < 300 ? storedFile(file, answer.body) : undefined;
          setBusy(kept ? '' : `The upload was refused (${answer.status}).`);
          if (kept) onChange(kept);
        } catch (x) { setBusy('The upload failed: ' + String((x as Error).message ?? x)); }
      }} />{stored ? <span className="as-field-help">{stored.name} ({Math.max(1, Math.round(stored.size / 1024))} KB)</span> : null}
        {busy ? <span className="as-field-help" role="status">{busy}</span> : null}</span>;
      break;
    }
    case 'geopoint': {
      const p = value && typeof value === 'object' ? value as { latitude?: number; longitude?: number } : {};
      const set = (k: 'latitude' | 'longitude', v: string) => onChange({ ...p, [k]: v === '' ? undefined : Number(v) });
      return (
        <fieldset className="as-field as-field-group" aria-describedby={describedBy} aria-invalid={error ? true : undefined}>
          <legend>{f.label}{f.required ? <span aria-hidden="true"> *</span> : null}</legend>
          <div className="as-field-geo">
            <label>Latitude<input type="number" min={-90} max={90} step="any" value={p.latitude ?? ''} onChange={e => set('latitude', e.target.value)} /></label>
            <label>Longitude<input type="number" min={-180} max={180} step="any" value={p.longitude ?? ''} onChange={e => set('longitude', e.target.value)} /></label>
          </div>
          {help ? <span id={help} className="as-field-help">{f.help}</span> : null}
          {err ? <span id={err} className="as-field-error">{error}</span> : null}
        </fieldset>
      );
    }
    default: control = <input {...common} type="text" placeholder={f.placeholder} value={text} onChange={e => onChange(e.target.value)} />;
  }
  return (
    <div className="as-field">
      <label htmlFor={id}>{f.label}{f.required ? <span aria-hidden="true"> *</span> : null}</label>
      {control}
      {help ? <span id={help} className="as-field-help">{f.help}</span> : null}
      {err ? <span id={err} className="as-field-error">{error}</span> : null}
    </div>
  );
}
