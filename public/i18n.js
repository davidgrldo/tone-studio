import {english, indonesianOverrides} from './locales.js';

export const LANGUAGE_KEY = 'tone-studio:language';
const documents = new WeakMap();
const textBindings = new WeakMap();
const attributeBindings = new WeakMap();
const validationBindings = new WeakMap();
const attributes = ['aria-label', 'title', 'placeholder', 'content'];
const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Source-language keys keep existing error messages compatible with the local server.
// Patterns are anchored: arbitrary song titles and chord notation are never rewritten.
const patterns = Object.keys(english).filter(key => /\{\w+\}/.test(key)).map(key => {
  const names = [...key.matchAll(/\{(\w+)\}/g)].map(match => match[1]);
  return {key, names, regex: new RegExp('^' + key.split(/\{\w+\}/).map(escape).join('(.+?)') + '$', 's')};
});

function readLanguage(doc) {
  try { return doc.defaultView.localStorage.getItem(LANGUAGE_KEY) === 'en' ? 'en' : 'id'; }
  catch { return 'id'; }
}
export function language(doc = globalThis.document) {
  return doc ? documents.get(doc)?.language || readLanguage(doc) : 'id';
}
export function translate(source, locale = language(), depth = 0) {
  const raw = String(source ?? '');
  const key = raw.trim();
  const catalog = locale === 'en' ? english : indonesianOverrides;
  if (Object.hasOwn(catalog, key)) return raw.replace(key, () => catalog[key]);
  if (locale !== 'en' || depth > 4) return raw;
  for (const pattern of patterns) {
    const match = pattern.regex.exec(key);
    if (!match) continue;
    const values = Object.fromEntries(pattern.names.map((name, index) => [name, translate(match[index + 1], locale, depth + 1)]));
    let rendered = english[pattern.key].replace(/\{(\w+)\}/g, (_, name) => values[name]);
    // Count-specific English nouns; do not rewrite arbitrary error/device text.
    if (pattern.key === '{count} dari {total} koleksi' && values.total === '1') rendered = rendered.replace(/items$/, 'item');
    if (pattern.key.includes(' segmen') && (values.total || values.count) === '1') rendered = rendered.replace('1 segments', '1 segment');
    if (pattern.key.startsWith('{count} input tersedia.') && values.count === '1') rendered = rendered.replace('1 inputs', '1 input');
    return raw.replace(key, () => rendered);
  }
  return raw;
}
export function setText(element, source) {
  const raw = String(source ?? '');
  element.textContent = translate(raw, language(element.ownerDocument));
  if (element.firstChild) textBindings.set(element.firstChild, {source: raw, rendered: element.textContent});
}
export function appendText(element, source) {
  const raw = String(source);
  const rendered = translate(raw, language(element.ownerDocument));
  const node = element.ownerDocument.createTextNode(rendered);
  textBindings.set(node, {source: raw, rendered});
  element.append(node);
}
export function setUserText(element, value) {
  element.textContent = String(value ?? '');
  if (element.firstChild) textBindings.set(element.firstChild, {literal: true});
}
export function setAttributeText(element, name, source) {
  const raw = String(source);
  const rendered = translate(raw, language(element.ownerDocument));
  element.setAttribute(name, rendered);
  const bindings = attributeBindings.get(element) || new Map();
  bindings.set(name, {source: raw, rendered});
  attributeBindings.set(element, bindings);
}
export function localizedOption(label, value, literal = false) {
  const option = document.createElement('option');
  option.value = value;
  if (literal) setUserText(option, label); else setText(option, label);
  return option;
}
export function localize(root = document) {
  const doc = root.ownerDocument || root;
  const locale = language(doc);
  function visit(node) {
    if (node.nodeType === 3) {
      const previous = textBindings.get(node);
      if (previous?.literal) return;
      const source = previous?.rendered === node.nodeValue ? previous.source : node.nodeValue;
      const rendered = translate(source, locale);
      textBindings.set(node, {source, rendered});
      if (node.nodeValue !== rendered) node.nodeValue = rendered;
      return;
    }
    if (node.nodeType === 1) {
      if (node.matches('script, style, [data-i18n-skip]')) return;
      for (const name of attributes) {
        if (!node.hasAttribute(name) || name === 'content' && !node.matches('meta[name=description]')) continue;
        const current = node.getAttribute(name), previous = attributeBindings.get(node)?.get(name);
        setAttributeText(node, name, previous?.rendered === current ? previous.source : current);
      }
      if (validationBindings.has(node)) node.setCustomValidity(translate(validationBindings.get(node), locale));
    }
    for (const child of node.childNodes) visit(child);
  }
  visit(root);
}
export function setLanguage(locale, doc = document, persist = true) {
  if (!['id', 'en'].includes(locale)) return;
  const state = documents.get(doc);
  if (!state) return;
  state.language = locale;
  doc.documentElement.lang = locale;
  if (persist) try { doc.defaultView.localStorage.setItem(LANGUAGE_KEY, locale); } catch { /* Still usable for this page. */ }
  const select = doc.getElementById('language-select');
  if (select) select.value = locale;
  localize(doc);
}
export function initI18n(doc = document) {
  if (!documents.has(doc)) {
    documents.set(doc, {language: readLanguage(doc)});
    doc.getElementById('language-select')?.addEventListener('change', event => setLanguage(event.target.value, doc));
    doc.addEventListener('invalid', event => {
      const input = event.target;
      if (!input.setCustomValidity) return;
      input.setCustomValidity('');
      const validity = input.validity;
      const source = validity.valueMissing ? (input.type === 'file' ? 'Pilih file terlebih dahulu.' : 'Isi kolom ini terlebih dahulu.')
        : validity.typeMismatch ? 'Masukkan alamat URL yang valid.'
        : validity.badInput ? 'Masukkan angka yang valid.'
        : validity.rangeUnderflow ? `Nilai minimal ${input.min}.`
        : validity.rangeOverflow ? `Nilai maksimal ${input.max}.`
        : validity.stepMismatch ? `Gunakan kelipatan ${input.step || 1} mulai dari ${input.min || 0}.`
        : 'Periksa kembali nilai kolom ini.';
      validationBindings.set(input, source);
      input.setCustomValidity(translate(source, language(doc)));
    }, true);
    for (const type of ['input', 'change']) doc.addEventListener(type, event => {
      if (!validationBindings.has(event.target)) return;
      event.target.setCustomValidity('');
      validationBindings.delete(event.target);
    });
    doc.defaultView?.addEventListener('storage', event => {
      if (event.key === LANGUAGE_KEY || event.key === null) setLanguage(event.newValue === 'en' ? 'en' : 'id', doc, false);
    });
  }
  setLanguage(language(doc), doc, false);
}
