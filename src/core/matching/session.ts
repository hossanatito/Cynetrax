import type { PickErrorCode, PickSession, PickState, PickWant } from '@/shared/contracts';
import type { ExtractionPattern, FieldKind, FieldSpec } from '@/shared/types';
import { findBlockLike, inferBlocks, pairBlocks, similarSiblings } from './block';
import { describeOddItem, itemsOfOtherList } from './exclude';
import { solveField, type FieldExample } from './fields';
import { solveItems, solveUnion } from './items';
import { companionName, defaultName } from './names';
import { findItems, matchesSafely, readField, readPage, toRows } from './read';
import { uniqueSelectors } from './selectors';
import { chainBetween, Shapes } from './structure';
import { companionKinds, linkOfText, resolvePick } from './target';
import { emailsIn, visibleText } from './values';

const SAMPLE_ROWS = 5;

interface Example extends FieldExample {
  fieldId: string;
}

/** Everything undo restores. Never changed in place. */
interface Snapshot {
  pattern: ExtractionPattern | null;
  examples: Example[];
  /** Blocks the user removed. */
  rejected: Element[];
  /** Field that a further example is for. */
  active: string | null;
  nextId: number;
  /** Nothing repeats: the whole page is the one item. */
  single: boolean;
}

const EMPTY: Snapshot = { pattern: null, examples: [], rejected: [], active: null, nextId: 1, single: false };

type Picked = { el: Element; kind: FieldKind };

export function createPickSession(doc: Document): PickSession {
  let now: Snapshot = EMPTY;
  let history: Snapshot[] = [];
  let error: PickErrorCode | undefined;

  const change = (next: Partial<Snapshot>, notice?: PickErrorCode): PickState => {
    history.push(now);
    now = { ...now, ...next };
    error = notice;
    return state();
  };
  const fail = (code?: PickErrorCode): PickState => {
    error = code;
    return state();
  };

  function state(): PickState {
    const { pattern } = now;
    const canUndo = history.length > 0;
    const base = { canUndo, ...(error ? { error } : {}) };
    if (!pattern) return { pattern: null, itemCount: 0, fields: [], sampleRows: [], ...base };
    const page = readPage(doc, pattern);
    const fields = pattern.fields.map((field, f) => {
      const reads = page.fields[f]!;
      const kinds = new Set<FieldKind>();
      let looked = 0;
      for (let i = 0; i < reads.length && looked < 10; i++) {
        if (!reads[i]!.els.length) continue;
        looked++;
        for (const kind of companionKinds(reads[i]!.els[0]!, page.items[i]!, field.kind)) kinds.add(kind);
      }
      return {
        id: field.id,
        name: field.name,
        kind: field.kind,
        filled: reads.filter((r) => r.values.length).length,
        sample: reads.find((r) => r.values.length)?.values[0] ?? '',
        companions: [...kinds].filter((kind) => !hasCompanion(pattern, field, kind)),
      };
    });
    const sampleRows = toRows(pattern, {
      items: page.items.slice(0, SAMPLE_ROWS),
      fields: page.fields.map((f) => f.slice(0, SAMPLE_ROWS)),
    }).map((r) => r.row);
    return { pattern: structuredClone(pattern), itemCount: page.items.length, fields, sampleRows, ...base };
  }

  const hasCompanion = (pattern: ExtractionPattern, field: FieldSpec, kind: FieldKind) =>
    pattern.fields.some((f) => f.kind === kind && f.locators.join() === field.locators.join());

  const names = () => now.pattern?.fields.map((f) => f.name) ?? [];
  const filled = (items: Element[], field: FieldSpec) => readField(items, field).filter((r) => r.values.length).length;
  /** Innermost item around the element. */
  const itemAround = (items: Element[], el: Element) => items.filter((i) => i.contains(el)).pop();
  const liveExamples = () => now.examples.filter((e) => e.item.isConnected && e.el.isConnected);

  function locatorsFor(items: Element[], item: Element, el: Element, shapes: Shapes): string[] {
    const solved = solveField(items, [{ item, el }], shapes);
    return solved.length ? solved : uniqueSelectors(el, item);
  }

  function makeField(items: Element[], item: Element, picked: Picked, shapes: Shapes): { field: FieldSpec; el: Element } {
    let { el } = picked;
    const field: FieldSpec = { id: `f${now.nextId}`, name: '', kind: picked.kind, locators: locatorsFor(items, item, el, shapes) };
    if (picked.kind === 'email') {
      // Some items may show the address as plain text: use the wrapper if that finds more.
      const own = emailsIn(el, item).join();
      let best = filled(items, field);
      for (let p = el; p !== item && p.parentElement; ) {
        p = p.parentElement;
        if (emailsIn(p, item).join() !== own) break;
        const wider = { ...field, locators: locatorsFor(items, item, p, shapes) };
        const n = filled(items, wider);
        if (n > best) {
          best = n;
          el = p;
          field.locators = wider.locators;
        }
      }
    }
    field.name = defaultName(picked.el, item, picked.kind, names());
    return { field, el };
  }

  function addField(items: Element[], item: Element, picked: Picked, base: Partial<Snapshot>, notice?: PickErrorCode): PickState {
    const { field, el } = makeField(items, item, picked, new Shapes());
    if (!field.locators.length) return fail('empty');
    const pattern = base.pattern ?? now.pattern!;
    return change(
      {
        ...base,
        pattern: { ...pattern, fields: [...pattern.fields, field] },
        examples: [...now.examples, { fieldId: field.id, item, el }],
        active: field.id,
        nextId: now.nextId + 1,
      },
      notice,
    );
  }

  function firstPick(picked: Picked): PickState {
    const shapes = new Shapes();
    const found = inferBlocks(picked.el, shapes);
    const selectors = found ? solveUnion(doc, found.blocks, {}) : [];
    if (!found || !selectors.length) {
      const pattern = { item: { selectors: ['body'], exclude: [] }, fields: [] };
      return addField([doc.body], doc.body, picked, { pattern, single: true }, 'no-repeat');
    }
    return addField(found.blocks, found.block, picked, { pattern: { item: { selectors, exclude: [] }, fields: [] } });
  }

  function pick(target: Element, want: PickWant = 'text'): PickState {
    if (want === 'both') return pickBoth(target);
    const resolved = resolvePick(target);
    if ('error' in resolved) return fail(resolved.error);
    // The address of the link around the text, read from the same place.
    const asLink = want === 'link' && resolved.kind === 'text' && linkOfText(resolved.el);
    const picked: Picked = asLink ? { el: resolved.el, kind: 'link' } : resolved;
    const { pattern } = now;
    if (!pattern) return firstPick(picked);

    const items = findItems(doc, pattern);
    const item = itemAround(items, picked.el);
    if (!item) return extend(picked);

    if (now.single) {
      const repeated = asRepeated(picked);
      if (repeated) return repeated;
    }
    const covering = pattern.fields.find((f) => {
      if (f.kind !== picked.kind) return false;
      return readField(items, f)[items.indexOf(item)]!.els.some(
        (el) => el === picked.el || ((el.contains(picked.el) || picked.el.contains(el)) && visibleText(el) === visibleText(picked.el)),
      );
    });
    if (covering) {
      // The same place again: it confirms the match and adds nothing.
      now = { ...now, active: covering.id };
      return fail();
    }
    return fillGap(items, item, picked) ?? addField(items, item, picked, {});
  }

  /** The text, then its link address as the column after it: one step for undo. */
  function pickBoth(target: Element): PickState {
    const steps = history.length;
    const before = new Set(now.pattern?.fields.map((f) => f.id));
    const first = pick(target, 'text');
    if (history.length === steps) return first;
    const pattern = now.pattern;
    const field = pattern?.fields.find((f) => !before.has(f.id)) ?? pattern?.fields.find((f) => f.id === now.active);
    if (!pattern || !field || field.kind !== 'text' || hasCompanion(pattern, field, 'link')) return first;
    const notice = error;
    addCompanion(field.id, 'link');
    // Undo goes back past both changes at once.
    if (history.length > steps + 1) history.splice(steps + 1, 1);
    error = notice;
    return state();
  }

  /** The active field found nothing in this item, and the pick looks like the same thing elsewhere in it. */
  function fillGap(items: Element[], item: Element, picked: Picked): PickState | null {
    const field = now.pattern!.fields.find((f) => f.id === now.active);
    const example = liveExamples().find((e) => e.fieldId === now.active);
    if (!field || !example || example.item === item || field.kind !== picked.kind) return null;
    if (filled([item], field)) return null;
    const shapes = new Shapes();
    const a = chainBetween(example.item, example.el);
    const b = chainBetween(item, picked.el);
    if (a.length !== b.length || !a.every((el, i) => shapes.sameKind(el, b[i]!))) return null;
    const refined = refineField(items, field, { item, el: picked.el }, shapes);
    return refined && replaceField(refined, { fieldId: field.id, item, el: picked.el }, {});
  }

  function replaceField(field: FieldSpec, example: Example, base: Partial<Snapshot>): PickState {
    const pattern = base.pattern ?? now.pattern!;
    const before = now.pattern!.fields.find((f) => f.id === field.id)!;
    return change({
      ...base,
      // Companions read from the same element, so they move along.
      pattern: {
        ...pattern,
        fields: pattern.fields.map((f) =>
          f.id === field.id ? field : f.locators.join() === before.locators.join() ? { ...f, locators: field.locators } : f,
        ),
      },
      examples: [...now.examples, example],
      active: field.id,
    });
  }

  /** The field with one more example, without losing values it finds now. */
  function refineField(items: Element[], field: FieldSpec, extra: FieldExample, shapes: Shapes): FieldSpec | null {
    const examples = [...liveExamples().filter((e) => e.fieldId === field.id), extra];
    const locators = solveField(items, examples, shapes);
    const refined = { ...field, locators };
    if (locators.length && filled([extra.item], refined) && filled(items, refined) > filled(items, field)) return refined;
    const added = solveField(items, [extra], shapes);
    if (!added.length) return null;
    const joined = field.locators.map((l, i) => `${l}, ${added[Math.min(i, added.length - 1)]!}`);
    return { ...field, locators: joined };
  }

  /** Nothing repeated around the first pick; a second one like it shows what does. */
  function asRepeated(picked: Picked): PickState | null {
    const [example] = liveExamples();
    const field = now.pattern!.fields[0]!;
    if (!example || now.pattern!.fields.length !== 1 || field.kind !== picked.kind) return null;
    const shapes = new Shapes();
    if (!shapes.sameKind(example.el, picked.el, true)) return null;
    return fromPair(example, field, picked, shapes);
  }

  function fromPair(example: Example, field: FieldSpec, picked: Picked, shapes: Shapes): PickState | null {
    const blocks = pairBlocks(example.el, picked.el, shapes)?.filter((b) => !now.rejected.includes(b));
    if (!blocks) return null;
    const current = now.single ? [] : findItems(doc, now.pattern!);
    if (blocks.some((b) => current.filter((i) => b.contains(i)).length > 1)) return null;
    const one = blocks.find((b) => b.contains(example.el));
    const two = blocks.find((b) => b.contains(picked.el));
    if (!one || !two) return null;
    const selectors = solveUnion(doc, blocks, { avoid: new Set(now.rejected) });
    const examples = [{ item: one, el: example.el }, { item: two, el: picked.el }];
    const locators = solveField(blocks, examples, shapes);
    if (!selectors.length || !locators.length) return null;
    return change({
      pattern: { ...now.pattern!, item: { selectors, exclude: now.pattern!.item.exclude }, fields: [{ ...field, locators }] },
      examples: examples.map((e) => ({ ...e, fieldId: field.id })),
      active: field.id,
      single: false,
    });
  }

  /** A further example outside every matched item: widen the item pattern to take it in. */
  function extend(picked: Picked, missed: Element = picked.el): PickState {
    const pattern = now.pattern!;
    const shapes = new Shapes();
    const items = findItems(doc, pattern);
    const active = pattern.fields.find((f) => f.id === now.active) ?? pattern.fields[0]!;
    const examples = liveExamples();
    const exampleItems = [...new Set(examples.map((e) => e.item))];
    const models = exampleItems.length ? exampleItems : items.slice(0, 3);

    const readable = (block: Element) => pattern.fields.filter((f) => filled([block], f)).length;
    const block = findBlockLike(missed, items, models, readable, shapes);
    if (!block) {
      const example = examples.find((e) => e.fieldId === active.id);
      const paired = pattern.fields.length === 1 && example && fromPair(example, active, picked, shapes);
      return paired || fail('no-common');
    }

    // A removed block that is now wanted, and its likes, are no longer rejected.
    const exclude = pattern.item.exclude.filter((selector) => !matchesSafely(block, selector));
    const rejected = now.rejected.filter((r) => r !== block && !(exclude.length < pattern.item.exclude.length && shapes.similar(block, r)));
    const avoid = new Set(rejected);
    const isNew = (el: Element) => !avoid.has(el) && !items.includes(el);
    const want = [...items, ...similarSiblings(block, shapes).filter(isNew)];
    const selectors = solveUnion(doc, want, {
      avoid,
      // What the examples have in common may show up in a third place too.
      accept: (el) => [block, ...models].some((m) => shapes.similar(m, el) && inSamePlace(m, el, shapes)),
    });
    const widened: ExtractionPattern = { ...pattern, item: { selectors, exclude } };
    const after = findItems(doc, widened);
    if (!after.includes(block) || items.some((i) => !after.includes(i))) return fail('no-common');

    const base = { pattern: widened, rejected };
    const read = readField([block], active)[0]!;
    const reached = read.els.some((el) => el.contains(picked.el) || picked.el.contains(el));
    if (!reached && picked.kind === active.kind && block.contains(picked.el) && (missed === picked.el || !readable(block))) {
      const refined = refineField(after, active, { item: block, el: picked.el }, shapes);
      if (refined && filled([block], refined)) {
        return replaceField(refined, { fieldId: active.id, item: block, el: picked.el }, base);
      }
    }
    if (!readable(block)) return fail('no-common');
    return change({ ...base, examples: [...now.examples, { fieldId: active.id, item: block, el: read.els[0] ?? picked.el }] });
  }

  function add(target: Element): PickState {
    if (!now.pattern) return pick(target);
    const picked = resolvePick(target);
    if ('error' in picked) return fail(picked.error);
    const items = findItems(doc, now.pattern);
    const item = itemAround(items, picked.el);
    // Already matched: at most the value was missed.
    if (item) return fillGap(items, item, picked) ?? fail();
    return extend(picked, picked.el);
  }

  function remove(target: Element): PickState {
    const { pattern } = now;
    if (!pattern) return fail();
    const items = findItems(doc, pattern);
    const wrong = itemAround(items, target);
    if (!wrong || items.length < 2) return fail();
    const shapes = new Shapes();
    const examples = liveExamples().filter((e) => e.item !== wrong && items.includes(e.item));
    const right = examples[0]?.item ?? items.find((i) => i !== wrong && i.parentElement === wrong.parentElement) ?? items.find((i) => i !== wrong)!;

    const dropped = itemsOfOtherList(wrong, right, items, shapes);
    if (dropped) {
      const rest = items.filter((i) => !dropped.includes(i));
      const rejected = [...now.rejected, ...dropped];
      const selectors = solveItems(doc, rest, { avoid: new Set(rejected), accept: (el) => pattern.item.exclude.some((s) => matchesSafely(el, s)) });
      const item = selectors.length
        ? { ...pattern.item, selectors }
        : { ...pattern.item, exclude: [...pattern.item.exclude, partSelector(dropped, right)] };
      return change({
        pattern: { ...pattern, item },
        rejected,
        examples: now.examples.filter((e) => !dropped.includes(e.item)),
      });
    }

    const rightItems = [...new Set([right, ...examples.map((e) => e.item)])];
    const selector = describeOddItem(wrong, rightItems, items);
    const gone = items.filter((i) => matchesSafely(i, selector));
    return change({
      pattern: { ...pattern, item: { ...pattern.item, exclude: [...pattern.item.exclude, selector] } },
      rejected: [...now.rejected, ...gone],
      examples: now.examples.filter((e) => !gone.includes(e.item)),
    });
  }

  /** "aside.sidebar li": every item in the part of the page that holds the dropped ones. */
  function partSelector(dropped: Element[], right: Element): string {
    let part = dropped[0]!;
    while (part.parentElement && !part.parentElement.contains(right)) part = part.parentElement;
    return part === dropped[0] ? describeOddItem(part, [right], dropped) : `${uniqueSelectors(part, doc)[0]} ${dropped[0]!.localName}`;
  }

  function addCompanion(fieldId: string, kind: FieldKind): PickState {
    const pattern = now.pattern;
    const field = pattern?.fields.find((f) => f.id === fieldId);
    if (!pattern || !field || field.kind === kind || hasCompanion(pattern, field, kind)) return fail();
    const companion: FieldSpec = {
      id: `f${now.nextId}`,
      name: companionName(field.name, kind, names()),
      kind,
      locators: [...field.locators],
    };
    if (!filled(findItems(doc, pattern), companion)) return fail('empty');
    const at = pattern.fields.indexOf(field) + 1;
    const fields = [...pattern.fields.slice(0, at), companion, ...pattern.fields.slice(at)];
    return change({ pattern: { ...pattern, fields }, nextId: now.nextId + 1 });
  }

  function removeField(fieldId: string): PickState {
    const pattern = now.pattern;
    if (!pattern?.fields.some((f) => f.id === fieldId)) return fail();
    const fields = pattern.fields.filter((f) => f.id !== fieldId);
    if (!fields.length) return change({ ...EMPTY, nextId: now.nextId });
    return change({
      pattern: { ...pattern, fields },
      examples: now.examples.filter((e) => e.fieldId !== fieldId),
      active: now.active === fieldId ? fields[fields.length - 1]!.id : now.active,
    });
  }

  function renameField(fieldId: string, name: string): PickState {
    const pattern = now.pattern;
    const clean = name.trim();
    const field = pattern?.fields.find((f) => f.id === fieldId);
    if (!pattern || !field || !clean || clean === field.name) return fail();
    return change({ pattern: { ...pattern, fields: pattern.fields.map((f) => (f === field ? { ...f, name: clean } : f)) } });
  }

  function undo(): PickState {
    const previous = history.pop();
    if (previous) now = previous;
    return fail();
  }

  function reset(): PickState {
    now = EMPTY;
    history = [];
    return fail();
  }

  function matches() {
    if (!now.pattern) return { items: [], values: [] };
    const page = readPage(doc, now.pattern);
    const values = now.pattern.fields.flatMap((field, f) =>
      page.fields[f]!.flatMap((read) => read.els.map((el) => ({ fieldId: field.id, el }))),
    );
    return { items: page.items, values };
  }

  return { pick, remove, add, addCompanion, removeField, renameField, undo, reset, state, matches };
}

/** Named alike, or without names, sitting in the same kind of surroundings. */
function inSamePlace(a: Element, b: Element, shapes: Shapes): boolean {
  if (!shapes.sameKind(a, b)) return false;
  if (shapes.of(a).semantic.size) return true;
  const levels = [a.parentElement, a.parentElement?.parentElement];
  const others = [b.parentElement, b.parentElement?.parentElement];
  return levels.every((l, i) => !!l && !!others[i] && shapes.sameKind(l, others[i]!));
}
