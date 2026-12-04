'use client';
import { useEffect } from 'react';
import { useApp } from '@/lib/store';
import { KM, KM_PATTERNS } from '@/lib/km';

const ATTRS = ['placeholder', 'title', 'aria-label'];
const original = new WeakMap<Node, string>(); // English text we replaced, so English can come back
const origAttr = new WeakMap<Element, Record<string, string>>();

function translate(s: string): string | null {
  const t = s.trim();
  if (!t || !/[A-Za-z]/.test(t)) return null;
  let out: string | undefined = KM[t];
  if (!out) {
    // "Quotations (3)" → translate the words, keep the count
    const m = t.match(/^(.+?)\s*\((\d[\d,]*)\)$/);
    if (m && KM[m[1]]) out = `${KM[m[1]]} (${m[2]})`;
  }
  if (!out) {
    // "+ Customer", "Total Sales 2026", "Search…", "Hide:"
    const m = t.match(/^([+⚡←→]?\s*)(.+?)(\s*(?:\d{4}|…|:|→))?$/);
    if (m && KM[m[2]]) out = `${m[1]}${KM[m[2]]}${m[3] || ''}`;
  }
  if (!out) for (const [re, rep] of KM_PATTERNS) if (re.test(t)) { out = t.replace(re, rep); break; }
  if (!out) return null;
  return s.replace(t, out);
}

function skip(el: Element | null): boolean {
  for (let e = el; e; e = e.parentElement) {
    if (e.matches?.('.paper, script, style, textarea, input, [contenteditable="true"], [data-no-tr]')) return true;
  }
  return false;
}

function translateNode(n: Node) {
  if (n.nodeType === 3) {
    const v = n.nodeValue || '';
    if (skip(n.parentElement)) return;
    const tr = translate(v);
    if (tr && tr !== v) { original.set(n, v); n.nodeValue = tr; }
  } else if (n.nodeType === 1) {
    const el = n as Element;
    if (skip(el)) return;
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (!v) continue;
      const tr = translate(v);
      if (tr && tr !== v) { origAttr.set(el, { ...(origAttr.get(el) || {}), [a]: v }); el.setAttribute(a, tr); }
    }
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let c = w.nextNode();
    while (c) { if (c.nodeType === 3) translateNode(c); else translateAttrs(c as Element); c = w.nextNode(); }
  }
}
function translateAttrs(el: Element) {
  if (skip(el)) return;
  for (const a of ATTRS) {
    const v = el.getAttribute(a); if (!v) continue;
    const tr = translate(v);
    if (tr && tr !== v) { origAttr.set(el, { ...(origAttr.get(el) || {}), [a]: v }); el.setAttribute(a, tr); }
  }
}
function restore(root: Node) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let c: Node | null = root;
  while (c) {
    if (c.nodeType === 3 && original.has(c)) { c.nodeValue = original.get(c)!; original.delete(c); }
    if (c.nodeType === 1 && origAttr.has(c as Element)) { for (const [a, v] of Object.entries(origAttr.get(c as Element)!)) (c as Element).setAttribute(a, v); origAttr.delete(c as Element); }
    c = w.nextNode();
  }
}

/** When Khmer is on, swaps the app's English words on screen for Khmer (see lib/km.ts). */
export function AutoTranslate() {
  const { lang } = useApp();
  useEffect(() => {
    if (lang !== 'km') { restore(document.body); return; }
    translateNode(document.body);
    let busy = false;
    const obs = new MutationObserver((muts) => {
      if (busy) return;
      busy = true;
      for (const m of muts) {
        if (m.type === 'characterData') translateNode(m.target);
        else if (m.type === 'attributes') translateAttrs(m.target as Element);
        else m.addedNodes.forEach((n) => translateNode(n));
      }
      obs.takeRecords(); // ignore our own changes
      busy = false;
    });
    obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    return () => obs.disconnect();
  }, [lang]);
  return null;
}
