// A directory of 30 people whose addresses are shown in different ways.
import { FIRST, LAST, cap, each, esc, html, layout, range, rng, slug, words } from './util.mjs';

const r = rng(77);
export const NONE = 17; // this person has no address
const KINDS = ['name', 'subject', 'text', 'both'];
export const people = range(30).map((i) => {
  const first = FIRST[i % 16];
  const last = LAST[(i * 7 + (i >> 4)) % 16];
  const kind = i === NONE ? 'none' : KINDS[i % 4];
  // One address has a plus sign, which is percent-encoded in its link.
  const user = `${slug(first)}.${slug(last)}`.toLowerCase() + (i === 5 ? '+press' : '');
  return { name: `${first} ${last}`, role: cap(words(r, 2)), kind, email: kind === 'none' ? '' : `${user}@example.${i % 3 ? 'com' : 'org'}` };
});

const contact = {
  name: (p) => `<a href="mailto:${p.email}">${esc(p.name)}</a>`,
  subject: (p) => `<a href="mailto:${p.email.replace('+', '%2B')}?subject=Hello%20there&amp;body=Hi">Send a message</a>`,
  text: (p) => `<span>Write to ${p.email}.</span>`,
  both: (p) => `<a href="mailto:${p.email}">${p.email}</a>`,
  none: () => '<span>No address given</span>',
};

export function handle({ path }) {
  if (!/^\/emails\/?$/.test(path)) return null;
  return html(layout({
    title: 'Staff directory',
    body: `<div class="container"><h1>Staff directory</h1>
<ul class="edge-list directory">
${each(people, (p) => `<li class="person" data-kind="${p.kind}">
  <h3 class="person-name">${esc(p.name)}</h3>
  <p class="person-role">${p.role}</p>
  <p class="person-contact">${contact[p.kind](p)}</p>
</li>`)}
</ul></div>`,
  }));
}

export const rows = people.map(({ name, role, email }) => ({ name, role, email }));
