// DOM mínimo para testar a interface no Node, sem dependências.
// Cobre apenas o que a aplicação usa; não é um navegador.

import { readFileSync } from 'node:fs';
import { setTimeout as realSetTimeout } from 'node:timers';

const VOID = new Set(['meta', 'link', 'input', 'br', 'img', 'hr']);
const TAG = /<(\/?)([a-zA-Z][\w-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g;
const ATTRIBUTE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
const PART = /#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]|:(checked)|^([a-z][\w-]*)/g;

export const sleep = (ms = 0) => new Promise((resolve) => realSetTimeout(resolve, ms));

/** Espera uma condição ficar verdadeira (leituras de arquivo e diálogos são assíncronos). */
export async function until(condition, what = 'condição') {
  for (let i = 0; i < 400; i += 1) {
    if (condition()) return;
    await sleep(5);
  }
  throw new Error(`Tempo esgotado esperando: ${what}`);
}

const camel = (name) => name.replace(/-(\w)/g, (_, c) => c.toUpperCase());

export class Element {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.attributes = new Map();
    this.childNodes = [];
    this.parent = null;
    this.listeners = new Map();
    this.dataset = {};
    this.style = { values: {}, setProperty(name, value) { this.values[name] = value; } };
    this.hidden = false;
    this.disabled = false;
    this.checked = false;
    this.files = [];
    this.returnValue = '';
    this.open = false;
    this.ownValue = null;
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
    if (name.startsWith('data-')) this.dataset[camel(name.slice(5))] = String(value);
    else if (name === 'value') this.ownValue = String(value);
    else if (['hidden', 'disabled', 'checked'].includes(name)) this[name] = true;
    else if (['id', 'type', 'min', 'max', 'step', 'href'].includes(name)) this[name] = String(value);
    else if (name === 'class') this.className = String(value);
  }

  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }

  get parentElement() {
    return this.parent;
  }

  get children() {
    return this.childNodes.filter((node) => node instanceof Element);
  }

  get value() {
    if (this.tagName !== 'SELECT') return this.ownValue ?? '';
    const options = this.children.map((option) => option.value);
    return options.includes(this.ownValue) ? this.ownValue : (options[0] ?? '');
  }

  set value(value) {
    this.ownValue = String(value);
  }

  get textContent() {
    return this.childNodes.map((n) => (n instanceof Element ? n.textContent : n)).join('');
  }

  set textContent(value) {
    this.replaceChildren(String(value));
  }

  get classList() {
    const list = () => (this.className ?? '').split(/\s+/).filter(Boolean);
    return {
      contains: (name) => list().includes(name),
      add: (name) => { this.className = [...new Set([...list(), name])].join(' '); },
      remove: (name) => { this.className = list().filter((n) => n !== name).join(' '); },
      toggle: (name, force) => (force ? this.classList.add(name) : this.classList.remove(name)),
    };
  }

  append(...nodes) {
    for (const node of nodes) {
      if (node instanceof Element) node.parent = this;
      this.childNodes.push(node instanceof Element ? node : String(node));
    }
  }

  replaceChildren(...nodes) {
    this.childNodes = [];
    this.append(...nodes);
  }

  remove() {
    if (this.parent) this.parent.childNodes = this.parent.childNodes.filter((n) => n !== this);
    this.parent = null;
  }

  matches(selector) {
    return [...selector.matchAll(PART)].every(([, id, cls, attr, expected, checked, tag]) => {
      if (id) return this.id === id;
      if (cls) return this.classList.contains(cls);
      if (checked) return this.checked;
      if (tag) return this.tagName === tag.toUpperCase();
      const value = attr.startsWith('data-') ? this.dataset[camel(attr.slice(5))] : this.attributes.get(attr);
      return value !== undefined && (expected === undefined || value === expected);
    });
  }

  querySelectorAll(selector) {
    const chain = selector.trim().split(/\s+/);
    const found = [];
    const walk = (node, ancestors) => {
      for (const child of node.children) {
        let index = chain.length - 2;
        for (let i = ancestors.length - 1; i >= 0 && index >= 0; i -= 1) {
          if (ancestors[i].matches(chain[index])) index -= 1;
        }
        if (index < 0 && child.matches(chain[chain.length - 1])) found.push(child);
        walk(child, [...ancestors, child]);
      }
    };
    walk(this, [this]);
    return found;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  addEventListener(type, listener, options = {}) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push({ listener, once: options.once === true });
  }

  /** Dispara o evento no elemento e o propaga até a raiz. */
  fire(type, extra = {}) {
    const event = { type, target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...extra };
    for (let node = this; node; node = node.parent) {
      for (const entry of [...(node.listeners.get(type) ?? [])]) {
        if (entry.once) node.listeners.set(type, node.listeners.get(type).filter((e) => e !== entry));
        entry.listener(event);
      }
    }
    return event;
  }

  click() {
    if (this.tagName === 'A') Element.downloads.push(this.download);
    this.fire('click');
  }

  showModal() { this.open = true; }

  close(returnValue = '') {
    this.open = false;
    this.returnValue = returnValue;
    this.fire('close');
  }

  checkValidity() {
    if (this.value === '') return true;
    const number = Number(this.value);
    return Number.isFinite(number) && number >= Number(this.min ?? -Infinity) && number <= Number(this.max ?? Infinity);
  }

  focus() {}

  scrollIntoView() {}
}
Element.downloads = [];

function parseHtml(html) {
  const root = new Element('html');
  const stack = [root];
  const source = html.replace(/<!--[\s\S]*?-->|<!DOCTYPE[^>]*>/gi, '').replace(/<script[\s\S]*?<\/script>/g, '');
  let last = 0;
  for (const match of source.matchAll(TAG)) {
    const [whole, closing, rawTag, attributes, selfClosing] = match;
    const tag = rawTag.toLowerCase();
    const text = source.slice(last, match.index);
    if (text.trim()) stack[stack.length - 1].append(text.trim());
    last = match.index + whole.length;
    if (tag === 'html') continue;
    if (closing) {
      stack.pop();
      continue;
    }
    const element = new Element(tag);
    for (const [, name, a, b, c] of attributes.matchAll(ATTRIBUTE)) element.setAttribute(name, a ?? b ?? c ?? '');
    stack[stack.length - 1].append(element);
    if (!VOID.has(tag) && !selfClosing) stack.push(element);
  }
  return root;
}

/** Instala document, window, localStorage e afins como globais, a partir do index.html real. */
export function installDom() {
  const root = parseHtml(readFileSync(new URL('../../index.html', import.meta.url), 'utf8'));
  const storage = new Map();
  const windowListeners = new Map();
  const blobs = [];

  globalThis.document = {
    title: 'Edital Planner',
    documentElement: root,
    body: root.querySelector('body'),
    createElement: (tag) => new Element(tag),
    querySelector: (selector) => root.querySelector(selector),
    querySelectorAll: (selector) => root.querySelectorAll(selector),
  };
  globalThis.window = {
    printed: 0,
    print() { this.printed += 1; },
    addEventListener: (type, listener) => windowListeners.set(type, listener),
    AudioContext: class {
      constructor() { this.currentTime = 0; this.destination = {}; this.beeps = 0; window.audio = this; }
      resume() {}
      createOscillator() { return { frequency: {}, connect: (node) => node, start: () => { this.beeps += 1; }, stop() {} }; }
      createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
    },
  };
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
  };
  globalThis.CSS = { escape: (value) => value };
  globalThis.FileReader = class {
    readAsArrayBuffer(file) {
      file.arrayBuffer().then((buffer) => { this.result = buffer; this.onload(); }, () => this.onerror());
    }
  };
  // Os dados do site são lidos do disco, como o navegador faria pela rede.
  globalThis.fetch = async (url) => {
    const body = readFileSync(url, 'utf8');
    return { ok: true, status: 200, json: async () => JSON.parse(body), text: async () => body };
  };
  const createObjectURL = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (blob) => { blobs.push(blob); return createObjectURL(blob); };

  // Avisos somem por temporizador; não devem segurar o processo de teste.
  const timeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms) => { const timer = timeout(fn, ms); timer.unref?.(); return timer; };

  return { root, storage, blobs, windowListeners, downloads: Element.downloads };
}
