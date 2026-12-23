import type { NextCandidate } from '@/shared/types';
import { candidateDetail, nextName } from './format';
import { readLimits, type LimitDraft } from './limits';
import { Button, Heading, Notice, NumberBox } from './parts';

const SCROLL: NextCandidate = { spec: { type: 'scroll', locators: [] }, score: 0, reasons: [] };
const NONE: NextCandidate = { spec: { type: 'none', locators: [] }, score: 0, reasons: [] };

export function NextStep({
  candidates,
  chosen,
  picking,
  note,
  draft,
  onDraft,
  onChoose,
  onPickMyself,
  onCancelPick,
  onBack,
  onStart,
}: {
  /** null while looking. */
  candidates: NextCandidate[] | null;
  chosen: NextCandidate | null;
  picking: boolean;
  note: string;
  draft: LimitDraft;
  onDraft: (d: LimitDraft) => void;
  onChoose: (c: NextCandidate) => void;
  onPickMyself: () => void;
  onCancelPick: () => void;
  onBack: () => void;
  onStart: () => void;
}) {
  const { errors } = readLimits(draft);
  const set = (key: keyof LimitDraft) => (v: string) => onDraft({ ...draft, [key]: v });
  const controls = (candidates ?? []).filter((c) => c.spec.type !== 'none');
  const hasScroll = controls.some((c) => c.spec.type === 'scroll');
  const onePage = chosen?.spec.type === 'none';
  const isChosen = (c: NextCandidate) =>
    chosen?.spec.type === c.spec.type && chosen.spec.locators[0] === c.spec.locators[0];
  const messages = [...new Set(Object.values(errors))];

  return (
    <div className="view">
      <div className="scroll">
        <section>
          <Heading>How does the list go on?</Heading>
          <p aria-live="polite">
            {candidates === null
              ? 'Looking for the next page button.'
              : controls.length
                ? 'The best guess is chosen and outlined on the page.'
                : 'No next page button was found. Pick it yourself, or collect only this page.'}
          </p>
          <div className="options" role="radiogroup" aria-label="Next page">
            {controls.map((c, i) => (
              <Option
                key={`${c.spec.type}:${c.spec.locators[0] ?? ''}`}
                name={nextName(c.spec.type)}
                detail={candidateDetail(c)}
                tag={i === 0 && candidates?.[0] === c && c.score > 0 ? 'Best guess' : undefined}
                checked={isChosen(c)}
                testid="next-candidate"
                onSelect={() => onChoose(c)}
              />
            ))}
            {candidates !== null && !hasScroll && (
              <Option
                name={nextName('scroll')}
                detail="More items load as you scroll down"
                checked={isChosen(SCROLL)}
                testid="next-scroll"
                onSelect={() => onChoose(SCROLL)}
              />
            )}
            {candidates !== null && (
              <Option
                name="No more pages"
                detail="Collect this page only"
                checked={isChosen(NONE)}
                testid="next-none"
                onSelect={() => onChoose(NONE)}
              />
            )}
          </div>
          {note && (
            <Notice tone="warn" testid="next-error">
              <p>{note}</p>
            </Notice>
          )}
          {picking ? (
            <Notice actions={<Button onClick={onCancelPick}>Cancel</Button>}>
              <p>Click the next button, page numbers or load more button on the page.</p>
            </Notice>
          ) : (
            <Button onClick={onPickMyself} data-testid="pick-next">
              Pick it myself
            </Button>
          )}
        </section>

        <section>
          <h2>When to stop</h2>
          <p className="hint">A blank box means no limit. The first limit reached ends the run.</p>
          <div className="limits">
            {!onePage && (
              <div className="limit">
                <span>After</span>
                <NumberBox
                  label="Number of pages"
                  value={draft.pages}
                  onChange={set('pages')}
                  error={errors.pages}
                  testid="limit-pages"
                />
                <span>pages</span>
              </div>
            )}
            <div className="limit">
              <span>After</span>
              <NumberBox
                label="Number of rows"
                value={draft.rows}
                onChange={set('rows')}
                error={errors.rows}
                testid="limit-rows"
              />
              <span>rows</span>
            </div>
            {!onePage && (
              <>
                <div className="limit">
                  <span>Pages</span>
                  <NumberBox
                    label="First page"
                    value={draft.from}
                    onChange={set('from')}
                    error={errors.from}
                    testid="range-from"
                  />
                  <span>to</span>
                  <NumberBox
                    label="Last page"
                    value={draft.to}
                    onChange={set('to')}
                    error={errors.to}
                    testid="range-to"
                  />
                </div>
                <div className="limit">
                  <span>Wait</span>
                  <NumberBox
                    decimal
                    label="Shortest wait in seconds"
                    value={draft.delayMin}
                    onChange={set('delayMin')}
                    error={errors.delayMin}
                    testid="delay-min"
                  />
                  <span>to</span>
                  <NumberBox
                    decimal
                    label="Longest wait in seconds"
                    value={draft.delayMax}
                    onChange={set('delayMax')}
                    error={errors.delayMax}
                    testid="delay-max"
                  />
                  <span>seconds</span>
                </div>
                <p className="hint">A wait before each new page makes it less likely that the site blocks you.</p>
              </>
            )}
          </div>
        </section>
      </div>
      <div className="foot">
        {messages.map((m) => (
          <p key={m} className="error" role="alert" data-testid="limit-error">
            {m}
          </p>
        ))}
        <Button look="quiet" onClick={onBack} data-testid="back-to-items">
          Back
        </Button>
        <Button
          look="primary"
          onClick={onStart}
          disabled={!chosen || picking || messages.length > 0}
          data-testid="start-run"
        >
          Start run
        </Button>
      </div>
    </div>
  );
}

function Option({
  name,
  detail,
  tag,
  checked,
  testid,
  onSelect,
}: {
  name: string;
  detail: string;
  tag?: string;
  checked: boolean;
  testid: string;
  onSelect: () => void;
}) {
  return (
    <label className="option" data-testid={testid} data-selected={checked}>
      <input type="radio" name="next-control" checked={checked} onChange={onSelect} />
      <span className="option-text">
        <strong>{name}</strong>
        <small>{detail}</small>
      </span>
      {tag && <span className="tag">{tag}</span>}
    </label>
  );
}
