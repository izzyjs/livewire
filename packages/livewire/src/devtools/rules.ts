import { decodeEntities, outerHtml, tokenize, VOID, type StartTag, type Token } from './html.js'

export type IssueLevel = 'error' | 'warning'

export interface Issue {
  /** Stable rule name, e.g. `edge/tag-as-text`. */
  rule: string
  level: IssueLevel
  /** One line saying what is wrong. */
  message: string
  /** Why it matters, in a sentence or two. */
  why: string
  /** What to change. */
  fix: string
  /** What was found on the page, e.g. the leaked text. */
  found?: string
  /** Template the problem comes from, relative to the app root, when known. */
  file?: string
  line?: number
  /** Where it was seen: a URL, plus the Livewire component and action for updates. */
  url?: string
  component?: string
  action?: string
}

/** Text an Edge tag leaves behind when Edge did not read it as a tag. */
const EDGE_TAG = /@!?[A-Za-z][\w]*(?:\.[A-Za-z][\w]*)*\(/
/** `{{ … }}` that Edge did not interpolate. */
const MUSTACHE = /\{\{[^{}]+\}\}/

/** Text inside these is code shown on purpose, or not markup at all. */
const SKIP_TEXT_IN = new Set(['script', 'style', 'textarea', 'title', 'pre', 'code', 'kbd', 'samp'])

function snippet(text: string, index: number): string {
  const start = Math.max(0, index)
  const line = text.slice(start).split('\n')[0]
  return line.length > 120 ? line.slice(0, 117) + '…' : line.trimEnd()
}

/**
 * Edge only reads a tag (`@if`, `@each`, `@svg`, `@!component`…) at the start of
 * a line. Written after other markup on the same line, it is sent to the
 * browser as text.
 */
export function findEdgeTagsAsText(tokens: Token[]): Issue[] {
  const issues: Issue[] = []
  for (const token of tokens) {
    if (token.type !== 'text') continue
    if (token.parents.some((parent) => SKIP_TEXT_IN.has(parent))) continue
    const text = decodeEntities(token.text)

    const tag = EDGE_TAG.exec(text)
    if (tag) {
      issues.push({
        rule: 'edge/tag-as-text',
        level: 'error',
        message: 'Edge tag rendered as text',
        why: 'The page shows an Edge tag as text. Edge only reads a tag at the start of a line, so a tag written after other markup on the same line is printed as it is.',
        fix: 'Put the tag on its own line.',
        found: snippet(text, tag.index),
      })
      continue
    }

    const mustache = MUSTACHE.exec(text)
    if (mustache) {
      issues.push({
        rule: 'edge/mustache-as-text',
        level: 'warning',
        message: '{{ }} rendered as text',
        why: 'The page shows "{{ … }}" as text. Edge did not interpolate it, usually because it was escaped with @{{ or written inside a tag Edge did not read.',
        fix: 'Remove the @ before {{, or wrap code samples in <code> or <pre>.',
        found: snippet(text, mustache.index),
      })
    }
  }
  return issues
}

/**
 * Ids used by more than one element. Elements inside `<template>` are skipped:
 * Alpine clones them, so they are not on the page twice.
 */
export function findDuplicateIds(tokens: Token[]): Issue[] {
  const counts = new Map<string, number>()
  let inTemplate = 0
  for (const token of tokens) {
    if (token.type === 'start' && token.name === 'template' && !token.selfClosing) inTemplate++
    if (token.type === 'end' && token.name === 'template') inTemplate = Math.max(0, inTemplate - 1)
    if (token.type !== 'start' || inTemplate) continue
    const id = token.attrs.id
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  const issues: Issue[] = []
  for (const [id, count] of counts) {
    if (count < 2) continue
    issues.push({
      rule: 'html/duplicate-id',
      level: 'warning',
      message: `Duplicate id "${id}" (${count} elements)`,
      why: 'Labels, aria references and getElementById only reach the first element with an id. Livewire also uses ids to match elements during an update.',
      fix: 'Give each element its own id.',
      found: `id="${id}"`,
    })
  }
  return issues
}

/** Checks a rendered page or component: Edge tags shown as text, duplicate ids. */
export function checkHtml(html: string): Issue[] {
  const tokens = tokenize(html)
  return [...findEdgeTagsAsText(tokens), ...findDuplicateIds(tokens)]
}

/**
 * Identifies an element across two renders without its id: tag plus the
 * attributes that name it, plus its position among elements with the same.
 */
function signatures(tokens: Token[]): Map<string, { id: string; tag: StartTag }> {
  const result = new Map<string, { id: string; tag: StartTag }>()
  const seen = new Map<string, number>()
  // Open elements and their wire:key: an element inside a keyed row only pairs with the
  // same element of the same row, never with the one at its position in another list
  const open: Array<{ name: string; key?: string }> = []
  for (const token of tokens) {
    if (token.type === 'end') {
      const at = open.map((item) => item.name).lastIndexOf(token.name)
      if (at !== -1) open.length = at
      continue
    }
    if (token.type !== 'start') continue
    const scope = open.findLast((item) => item.key !== undefined)?.key ?? ''
    if (!token.selfClosing && !VOID.has(token.name))
      open.push({ name: token.name, key: token.attrs['wire:key'] })
    if (!token.attrs.id) continue
    const { attrs } = token
    const model = Object.keys(attrs).find((name) => name.startsWith('wire:model'))
    const named =
      attrs['wire:key'] ??
      attrs.name ??
      (model ? attrs[model] : undefined) ??
      attrs['aria-label'] ??
      attrs['data-izzy'] ??
      attrs.role ??
      ''
    const base = `${scope}|${token.name}|${named}`
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)
    result.set(`${base}|${n}`, { id: attrs.id, tag: token })
  }
  return result
}

function describe(tag: StartTag): string {
  const { attrs } = tag
  if (attrs.name) return `<${tag.name} name="${attrs.name}">`
  if (attrs['wire:key']) return `<${tag.name} wire:key="${attrs['wire:key']}">`
  if (attrs['aria-label']) return `<${tag.name} aria-label="${attrs['aria-label'].slice(0, 40)}">`
  return `<${tag.name}>`
}

/** The part two ids share at the start, cut at a separator: `izzy-menu-1a2b3c` → `izzy-menu-`. */
function family(a: string, b: string): string {
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  const cut = Math.max(a.lastIndexOf('-', i - 1), a.lastIndexOf('_', i - 1))
  return cut === -1 ? '' : a.slice(0, cut + 1)
}

/**
 * Elements whose id changed between two renders of the same page or component.
 * Livewire matches elements by id when they have no wire:key, so each update
 * replaces them with fresh server HTML: an open popover closes, what the
 * element drew in the browser is lost. Elements whose ids share a prefix
 * (`izzy-menu-…`, a component in a loop) are reported together.
 */
export function findUnstableIds(before: string, after: string): Issue[] {
  const a = signatures(tokenize(before))
  const b = signatures(tokenize(after))
  const groups = new Map<string, Array<{ from: string; to: string; tag: StartTag }>>()
  for (const [key, first] of a) {
    const second = b.get(key)
    if (!second || second.id === first.id) continue
    const prefix = family(first.id, second.id) || `<${second.tag.name}>`
    const group = groups.get(prefix) ?? []
    group.push({ from: first.id, to: second.id, tag: second.tag })
    groups.set(prefix, group)
  }

  const issues: Issue[] = []
  for (const [prefix, group] of groups) {
    // Name the element a developer recognises: a form field first, the outermost otherwise
    const sample = group.find((item) => item.tag.attrs.name) ?? group[0]
    const what = describe(sample.tag)
    const message =
      group.length === 1
        ? `${what} gets a new id on every render`
        : `${group.length} elements with ids ${prefix.startsWith('<') ? 'on ' + prefix : prefix + '…'} get new ids on every render, e.g. ${what}`
    issues.push({
      rule: 'livewire/unstable-id',
      level: 'warning',
      message,
      why: `Ids changed between two renders (${sample.from} → ${sample.to}). Livewire matches elements by id when they have no wire:key, so every update throws these elements away and puts fresh server HTML in their place: an open overlay closes and what they drew in the browser is lost.`,
      fix: 'Give them fixed ids, or a wire:key. With Izzy UI, update @izzyjs/ui: its components keep their ids.',
      found: `id="${sample.from}" → id="${sample.to}"`,
    })
  }
  return issues
}

export interface RenderedComponent {
  id: string
  name: string
  snapshot: string
  html: string
}

/** Livewire components in a page, with their snapshot and markup. */
export function extractComponents(html: string): RenderedComponent[] {
  const tokens = tokenize(html)
  const components: RenderedComponent[] = []
  tokens.forEach((token, index) => {
    if (token.type !== 'start' || !token.attrs['wire:snapshot']) return
    const snapshot = token.attrs['wire:snapshot']
    let name = ''
    try {
      name = JSON.parse(snapshot)?.memo?.name ?? ''
    } catch {}
    components.push({
      id: token.attrs['wire:id'] ?? '',
      name,
      snapshot,
      html: outerHtml(html, tokens, index),
    })
  })
  return components
}
