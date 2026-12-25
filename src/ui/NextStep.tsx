import type { ReactNode } from 'react';
import type { NextCandidate } from '@/shared/types';
import { candidateDetail, nextName } from './format';
import { readLimits, type LimitDraft } from './limits';
import { LimitErrors, LimitFields } from './LimitFields';
import { Button, Heading, Icon, Notice, Stage } from './parts';

const SCROLL: NextCandidate = { spec: { type: 'scroll', locators: [] }, score: 0, reasons: [] };
const NONE: NextCandidate = { spec: { type: 'none', locators: [] }, score: 0, reasons: [] };

export function NextStep({
  site,
  menu,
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
  site: string;
  menu: ReactNode;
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
  const controls = (candidates ?? []).filter((c) => c.spec.type !== 'none');
  const hasScroll = controls.some((c) => c.spec.type === 'scroll');
  const onePage = chosen?.spec.type === 'none';
  const isChosen = (c: NextCandidate) =>
    chosen?.spec.type === c.spec.type && chosen.spec.locators[0] === c.spec.locators[0];
  const invalid = Object.keys(errors).length > 0;

  return (
    <div className="view">
      <div className="scroll">
        <Stage
          title={site}
          titleId="site-name"
          left={
            <button
              type="button"
              className="icon-btn"
              aria-label="Back to items"
              title="Back to items"
              data-testid="back-to-items"
              onClick={onBack}
            >
              <Icon name="back" />
            </button>
          }
          right={menu}
        >
          <Heading>How does the list continue?</Heading>
          <p aria-live="polite">
            {candidates === null
              ? 'Looking for the next page button.'
              : controls.length
                ? 'The best guess is chosen and outlined on the page.'
                : 'No next page button was found. Pick it yourself, or collect only this page.'}
          </p>
        </Stage>
        <div className="body">
          <section>
            <div className="card rows options" role="radiogroup" aria-label="Next page">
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

          <LimitFields draft={draft} onDraft={onDraft} onePage={onePage} />
        </div>
      </div>
      <div className="foot">
        <LimitErrors draft={draft} />
        <Button
          look="primary"
          onClick={onStart}
          disabled={!chosen || picking || invalid}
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
