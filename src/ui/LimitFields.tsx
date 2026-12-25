import { readLimits, type LimitDraft } from './limits';
import { NumberBox } from './parts';

/** "When to stop" and "Speed": the same boxes before a new run and before a recipe runs. */
export function LimitFields({
  draft,
  onDraft,
  onePage,
}: {
  draft: LimitDraft;
  onDraft: (d: LimitDraft) => void;
  /** Only one page is read, so page limits and the wait between pages do not apply. */
  onePage: boolean;
}) {
  const { errors } = readLimits(draft);
  const set = (key: keyof LimitDraft) => (v: string) => onDraft({ ...draft, [key]: v });
  return (
    <>
      <section>
        <h2>When to stop</h2>
        <div className="card rows">
          {!onePage && (
            <div className="limit">
              <span>Most pages</span>
              <div className="limit-boxes">
                <NumberBox
                  label="Most pages"
                  placeholder="No limit"
                  value={draft.pages}
                  onChange={set('pages')}
                  error={errors.pages}
                  testid="limit-pages"
                />
              </div>
            </div>
          )}
          <div className="limit">
            <span>Most rows</span>
            <div className="limit-boxes">
              <NumberBox
                label="Most rows"
                placeholder="No limit"
                value={draft.rows}
                onChange={set('rows')}
                error={errors.rows}
                testid="limit-rows"
              />
            </div>
          </div>
          {!onePage && (
            <div className="limit">
              <span>Only pages</span>
              <div className="limit-boxes">
                <NumberBox
                  label="First page"
                  placeholder="First"
                  value={draft.from}
                  onChange={set('from')}
                  error={errors.from}
                  testid="range-from"
                />
                <span>to</span>
                <NumberBox
                  label="Last page"
                  placeholder="Last"
                  value={draft.to}
                  onChange={set('to')}
                  error={errors.to}
                  testid="range-to"
                />
              </div>
            </div>
          )}
        </div>
      </section>
      {!onePage && (
        <section>
          <h2>Speed</h2>
          <div className="card">
            <div className="limit">
              <span>Seconds between pages</span>
              <div className="limit-boxes">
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
              </div>
            </div>
          </div>
          <p className="hint">A pause before each page makes it less likely that the site blocks you.</p>
        </section>
      )}
    </>
  );
}

/** The limit errors, each said once, for the foot of a screen. */
export function LimitErrors({ draft }: { draft: LimitDraft }) {
  const messages = [...new Set(Object.values(readLimits(draft).errors))];
  return (
    <>
      {messages.map((m) => (
        <p key={m} className="error" role="alert" data-testid="limit-error">
          {m}
        </p>
      ))}
    </>
  );
}
