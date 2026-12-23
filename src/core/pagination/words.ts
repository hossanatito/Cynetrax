/** What the label of a control says: next, more, previous, an arrow, a page number. */

export type LabelMeaning =
  | 'next'
  | 'more'
  | 'prev'
  | 'edge' // first or last page
  | 'arrow' // points forward, no words
  | 'arrow-back'
  | 'number'
  | 'loading'
  | 'other' // words that have nothing to do with paging
  | 'empty';

const set = (words: string) => new Set(words.split(/\s+/).filter(Boolean));

// Accents are stripped before comparing, so "nächste" is written "nachste".
const NEXT = set(`next older
  suivant suivante suivants suivantes anciens anciennes
  siguiente siguientes proxima proximo proximas proximos antiguas antiguos
  seguinte seguintes nachste nachster nachstes nachsten weiter altere
  successivo successiva successivi successive avanti prossima prossimo volgende oudere`);
const PREV = set(`previous prev newer back precedent precedente precedents precedentes precedenti
  anterior anteriores zuruck vorherige vorheriger vorherigen vorige indietro nieuwere neuere recents recientes`);
const EDGE = set(`first last erste letzte premier premiere dernier derniere primera primero ultima ultimo
  primeira primeiro prima primo eerste laatste`);

/** Words that may stand next to one of the words above without changing the meaning. */
const FILLER = set(`page pages results result posts entries items products records articles stories comments
  go to the of set batch show view load see click for on
  seite seiten ergebnisse beitrage produkte zur zum der die das
  pagina paginas resultados entradas productos articulos ir a la el los las de del
  resultats articles produits aller au aux le les plus vers page
  resultaten berichten producten naar ga risultati articoli prodotti vai alla al
  postagens produtos artigos para o os as`);

const NUMBER_FILLER = set(`page seite pagina current currently selected go to goto you re are on the a la
  actuelle aktuelle actual attuale atual huidige pag p`);

// "Read more", "learn more" and "more details" lead into an item, not to more items.
const MORE_PHRASES: RegExp[] = [
  /^(load|show|see|view|get|display|fetch|browse)( me)?( the)?( next)? (more|additional)\b/,
  /^(load|show) next\b/,
  /^more( (results|items|products|posts|entries|articles|stories|news|jobs|listings|comments|reviews|videos|photos|events))?$/,
  /^(charger|afficher|voir|montrer)( encore)? (plus|davantage)\b/,
  /^(plus|davantage) (de|d) (resultats|produits|articles|annonces)$/,
  /^(cargar|mostrar|ver) mas\b/,
  /^mas (resultados|productos|articulos|entradas|noticias)$/,
  /^(mehr|weitere)( \w+){0,2} (laden|anzeigen|zeigen|ansehen)$/,
  /^(lade|zeige) (mehr|weitere)\b/,
  /^(mehr|weitere)( (ergebnisse|produkte|beitrage|artikel|eintrage|treffer))?$/,
  /^(carregar|mostrar|ver|exibir) mais\b/,
  /^mais (resultados|produtos|artigos|noticias)$/,
  /^(carica|mostra|vedi|visualizza) (altri|altro|altre|di piu|piu|ancora)\b/,
  /^altri (risultati|prodotti|articoli)$/,
  /^meer( \w+){0,2} (laden|tonen|weergeven|bekijken)$/,
  /^(laad|toon|bekijk) meer\b/,
  /^meer( (resultaten|producten|berichten|artikelen))?$/,
];
const NOT_MORE =
  /\b(no|less|weniger|moins|menos|meno|minder|details?|info|information|about|filters?|options?|categories|brands|like this|read|learn|erfahren|lesen|leer|lire)\b/;
const LOADING = /^(loading|please wait|chargement|cargando|carregando|caricamento|wird geladen|ladt|laden|bezig)( \w+){0,2}$/;

const FORWARD = '›»→>❯❱▶►⟩⇒➔➜➡⏵⯈';
const BACKWARD = '‹«←<❮❰◀◄⟨⇐⬅⏴⯇';

export function normalise(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f\ufe0f]/g, '')
    .toLowerCase()
    // Icon fonts put the icon's name in the text.
    .replace(/\b(chevron_right|navigate_next|arrow_forward(_ios)?|keyboard_arrow_right|arrow_right(_alt)?)\b/g, ' › ')
    .replace(/\b(chevron_left|navigate_before|arrow_back(_ios)?|keyboard_arrow_left|arrow_left)\b/g, ' ‹ ')
    .replace(/\b(right (arrow|chevron)|(arrow|chevron)[ -]right)\b/g, ' › ')
    .replace(/\b(left (arrow|chevron)|(arrow|chevron)[ -]left)\b/g, ' ‹ ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function wordsOf(text: string): string[] {
  return normalise(text).match(/[\p{L}\p{N}]+/gu) ?? [];
}

const isDigits = (w: string) => /^\d+$/.test(w);

export function labelMeaning(raw: string): LabelMeaning {
  const text = normalise(raw);
  if (!text) return 'empty';
  const words = wordsOf(text);
  const forward = [...FORWARD].some((c) => text.includes(c));
  const backward = [...BACKWARD].some((c) => text.includes(c));

  if (words.length === 0) {
    if (forward !== backward) return forward ? 'arrow' : 'arrow-back';
    return 'other';
  }
  if (pageNumber(raw) !== null) return forward ? 'arrow' : backward ? 'arrow-back' : 'number';
  if (words.length > 8) return 'other';

  const letters = words.filter((w) => !isDigits(w));
  const phrase = letters.join(' ');
  if (LOADING.test(phrase)) return 'loading';
  if (!NOT_MORE.test(phrase) && letters.length <= 6 && MORE_PHRASES.some((re) => re.test(phrase))) return 'more';

  const onlyPaging = (core: Set<string>) =>
    letters.some((w) => core.has(w)) && letters.every((w) => core.has(w) || FILLER.has(w));
  if (onlyPaging(PREV)) return 'prev';
  if (onlyPaging(EDGE)) return 'edge';
  if (onlyPaging(NEXT)) return 'next';
  if (letters.every((w) => FILLER.has(w)) && forward !== backward) return forward ? 'arrow' : 'arrow-back';
  return 'other';
}

/** "3", "[3]", "Page 3", "3 (current)" -> 3. Null for anything else. */
export function pageNumber(raw: string): number | null {
  const words = wordsOf(raw);
  if (words.length === 0 || words.length > 7) return null;
  const digits = words.filter(isDigits);
  if (digits.length !== 1 || digits[0]!.length > 6) return null;
  if (/[-+.,$€£%]\s*\d|\d\s*[+%$€£]|\d[.,:]\d/.test(raw)) return null;
  return words.every((w) => isDigits(w) || NUMBER_FILLER.has(w)) ? Number(digits[0]) : null;
}

/** Same label apart from counts and arrows, e.g. "Show more (20)" and "Show more (10)". */
export function sameLabel(a: string, b: string): boolean {
  const strip = (s: string) =>
    normalise(s)
      .replace(/\d+/g, '#')
      .replace(/\s+/g, ' ')
      .trim();
  return strip(a) === strip(b);
}

/** Splits "pagination-next", "btnNext", "pager__next" into lower-case words. */
export function tokenWords(token: string): string[] {
  return token
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .split(/[-_]+/)
    .filter(Boolean);
}
