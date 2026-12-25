import { useState } from 'react';
import type { ColumnView, Recipe } from '@/shared/types';
import { moveColumn, patchColumn } from './columns';
import { count, nextName } from './format';
import { LimitErrors, LimitFields } from './LimitFields';
import { draftOf, readLimits, type LimitDraft } from './limits';
import { Button, Heading, Icon, NameInput, Stage } from './parts';

/** What can change before a recipe runs again: when to stop, speed and columns. */
export function RecipeSetup({
  recipe,
  startUrl,
  busy,
  onRun,
  onCancel,
}: {
  recipe: Recipe;
  startUrl: string;
  /** A run is going on, so no other can start. */
  busy: boolean;
  onRun: (edited: Recipe, remember: boolean) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<LimitDraft>(() => draftOf(recipe.limits, recipe.delay));
  const [columns, setColumns] = useState<ColumnView[]>(recipe.columns);
  const [remember, setRemember] = useState(true);
  const onePage = recipe.next.type === 'none';
  const { limits, delay, errors } = readLimits(draft);
  const shown = columns.filter((c) => !c.hidden);
  const removed = columns.filter((c) => c.hidden);
  const ready = !busy && !Object.keys(errors).length && shown.length > 0;

  const run = () => {
    if (!ready) return;
    onRun({ ...recipe, limits: onePage ? { maxRows: limits.maxRows } : limits, delay, columns }, remember);
  };

  return (
    <div className="view" data-testid="recipe-setup">
      <div className="scroll">
        <Stage
          title={recipe.site}
          left={
            <button
              type="button"
              className="icon-btn"
              aria-label="Back to recipes"
              title="Back to recipes"
              data-testid="recipe-setup-back"
              onClick={onCancel}
            >
              <Icon name="back" />
            </button>
          }
        >
          <Heading>{recipe.name}</Heading>
          <p className="one-line" title={startUrl}>
            {nextName(recipe.next.type)}, from {startUrl}
          </p>
        </Stage>
        <div className="body">
          <LimitFields draft={draft} onDraft={setDraft} onePage={onePage} />
          <section>
            <h2>Columns</h2>
            <ul className="card rows fields" data-testid="setup-columns">
              {shown.map((c, i) => (
                <li key={c.id} data-testid={`setup-column-${c.id}`}>
                  <div className="field-top">
                    <NameInput
                      value={c.name}
                      label={`Column name, now ${c.name}`}
                      testid={`setup-name-${c.id}`}
                      onSave={(name) => setColumns((all) => patchColumn(all, c.id, { name }))}
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Move ${c.name} up`}
                      title="Move up"
                      disabled={i === 0}
                      data-testid={`setup-up-${c.id}`}
                      onClick={() => setColumns((all) => moveColumn(all, c.id, i - 1))}
                    >
                      <Icon name="up" />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Move ${c.name} down`}
                      title="Move down"
                      disabled={i === shown.length - 1}
                      data-testid={`setup-down-${c.id}`}
                      onClick={() => setColumns((all) => moveColumn(all, c.id, i + 1))}
                    >
                      <Icon name="down" />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Remove ${c.name}`}
                      title={shown.length === 1 ? 'Keep at least one column' : 'Remove column'}
                      disabled={shown.length === 1}
                      data-testid={`setup-remove-${c.id}`}
                      onClick={() => setColumns((all) => patchColumn(all, c.id, { hidden: true }))}
                    >
                      <Icon name="close" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            {removed.length > 0 && (
              <>
                <p className="hint">Removed columns are still read, so they can be brought back after the run.</p>
                <div className="chips">
                  {removed.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="chip"
                      title={`Bring back ${c.name}`}
                      aria-label={`Bring back ${c.name}`}
                      data-testid={`setup-restore-${c.id}`}
                      onClick={() => setColumns((all) => patchColumn(all, c.id, { hidden: false }))}
                    >
                      <Icon name="restore" size={16} />
                      {c.name}
                    </button>
                  ))}
                </div>
              </>
            )}
          </section>
          <label className="switch card setup-remember">
            <span>Remember these changes in the recipe</span>
            <input
              type="checkbox"
              role="switch"
              checked={remember}
              data-testid="recipe-remember"
              onChange={(e) => setRemember(e.currentTarget.checked)}
            />
          </label>
          {busy && <p className="hint">A run is going on. This recipe can run once it has ended or paused.</p>}
        </div>
      </div>
      <div className="foot">
        <LimitErrors draft={draft} />
        <Button look="primary" onClick={run} disabled={!ready} data-testid="recipe-start">
          Run with {count(shown.length, 'column')}
        </Button>
      </div>
    </div>
  );
}
