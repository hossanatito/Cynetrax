import { useMemo, type ReactNode } from 'react';
import { buildTable } from '@/core/output';
import type { PickErrorCode, PickFieldState, PickMode, PickState } from '@/shared/contracts';
import type { ColumnView, FieldKind } from '@/shared/types';
import { count } from './format';
import { Button, Icon, Marked, NameInput, Notice } from './parts';
import { Sheet } from './Sheet';

const ERRORS: Record<PickErrorCode, string> = {
  canvas: 'This text is drawn as a picture, so it cannot be read. Pick text beside it instead.',
  'no-repeat': 'Nothing else on the page looks like this. You can keep it as one row, or undo and pick something else.',
  'no-common': 'This has nothing in common with your first pick. Pick another item from the same list.',
  empty: 'There is no text, link or image here. Pick something else.',
};

const COMPANIONS: Record<FieldKind, string> = {
  text: 'Add text',
  link: 'Add link address',
  image: 'Add image address',
  email: 'Add email',
};

const MODES: { id: PickMode; label: string; help: string }[] = [
  {
    id: 'pick',
    label: 'Pick',
    help: 'Click another part of an item to add a column. If items are missing, click one of them.',
  },
  { id: 'remove', label: 'Remove a wrong match', help: 'Click an outlined item you do not want. Others like it go too.' },
  { id: 'add', label: 'Add a missed one', help: 'Click an item that should be outlined but is not.' },
];

export function PickStep({
  pick,
  picking,
  mode,
  note,
  before,
  onStart,
  onCancel,
  onDone,
  onUndo,
  onReset,
  onRename,
  onRemove,
  onCompanion,
}: {
  pick: PickState | null;
  picking: boolean;
  mode: PickMode;
  note: string;
  before: ReactNode;
  onStart: (m: PickMode) => void;
  onCancel: () => void;
  onDone: () => void;
  onUndo: () => void;
  onReset: () => void;
  onRename: (id: string, name: string) => void;
  onRemove: (id: string) => void;
  onCompanion: (id: string, kind: FieldKind) => void;
}) {
  const matched = !!pick?.itemCount && !!pick.pattern;
  const warning = (note || (pick?.error && picking)) && (
    <Notice tone="warn" testid="pick-error">
      <p>{note || ERRORS[pick!.error!]}</p>
    </Notice>
  );

  if (!matched) {
    return (
      <div className="view">
        <div className="scroll">
          {before}
          {picking ? (
            <section aria-live="polite">
              <h1>Click an item on the page</h1>
              <p>Move over the page to see what would be picked. Links will not open while you pick.</p>
            </section>
          ) : (
            <section>
              <h1>Pick what you want to collect</h1>
              <p>Click one item on the page, such as a title or a price. Cynetrax finds the others like it.</p>
            </section>
          )}
          {warning}
          <div className="actions">
            {picking ? (
              <Button onClick={onCancel} data-testid="cancel-picking">
                Stop picking
              </Button>
            ) : (
              <Button look="primary" onClick={() => onStart('pick')} data-testid="start-picking">
                Start picking
              </Button>
            )}
          </div>
          <p className="hint">Highlighting text with the mouse works as well.</p>
        </div>
      </div>
    );
  }

  const current = MODES.find((m) => m.id === mode) ?? MODES[0]!;
  return (
    <div className="view">
      <div className="scroll">
        {before}
        <section>
          <Marked swipe={pick.itemCount} n={pick.itemCount} testid="item-count">
            {count(pick.itemCount, 'item')} matched
          </Marked>
          <div className="modes" role="group" aria-label="What a click on the page does">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={picking && mode === m.id}
                data-testid={`mode-${m.id}`}
                onClick={() => onStart(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
          <p className="hint">
            {picking ? current.help : 'Picking is off, so the page works as usual. Choose one of these to go on.'}
          </p>
        </section>
        {warning}
        <section>
          <h2>Columns</h2>
          <ul className="fields" data-testid="columns">
            {pick.fields.map((f) => (
              <Field
                key={f.id}
                field={f}
                items={pick.itemCount}
                onlyOne={pick.fields.length === 1}
                onRename={onRename}
                onRemove={onRemove}
                onCompanion={onCompanion}
              />
            ))}
          </ul>
        </section>
        <Sample pick={pick} />
      </div>
      <div className="foot">
        <Button look="quiet" onClick={onUndo} disabled={!pick.canUndo} data-testid="undo">
          <Icon name="undo" />
          Undo
        </Button>
        <Button look="quiet" onClick={onReset} data-testid="reset">
          Start over
        </Button>
        <Button look="primary" onClick={onDone} disabled={!pick.fields.length} data-testid="done-picking">
          Continue
        </Button>
      </div>
    </div>
  );
}

function Field({
  field,
  items,
  onlyOne,
  onRename,
  onRemove,
  onCompanion,
}: {
  field: PickFieldState;
  items: number;
  onlyOne: boolean;
  onRename: (id: string, name: string) => void;
  onRemove: (id: string) => void;
  onCompanion: (id: string, kind: FieldKind) => void;
}) {
  const missing = items - field.filled;
  return (
    <li data-testid={`field-${field.id}`}>
      <div className="field-top">
        <NameInput
          value={field.name}
          label={`Column name, now ${field.name}`}
          testid={`field-name-${field.id}`}
          onSave={(name) => onRename(field.id, name)}
        />
        {missing > 0 && <small>{missing.toLocaleString()} blank</small>}
        <button
          type="button"
          className="icon-btn"
          aria-label={`Delete ${field.name}`}
          title={onlyOne ? 'Use Start over to remove the last column' : 'Delete column'}
          disabled={onlyOne}
          data-testid={`field-remove-${field.id}`}
          onClick={() => onRemove(field.id)}
        >
          <Icon name="close" />
        </button>
      </div>
      <p className="sample" title={field.sample}>
        {field.sample || 'Blank in the first item'}
      </p>
      {field.companions.length > 0 && (
        <div className="companions">
          {field.companions.map((kind) => (
            <button
              key={kind}
              type="button"
              data-testid={`companion-${field.id}-${kind}`}
              onClick={() => onCompanion(field.id, kind)}
            >
              <Icon name="plus" />
              {COMPANIONS[kind]}
            </button>
          ))}
        </div>
      )}
    </li>
  );
}

function Sample({ pick }: { pick: PickState }) {
  const table = useMemo(() => {
    const columns: ColumnView[] = pick.fields.map((f) => ({
      id: f.id,
      name: f.name,
      kind: f.kind,
      type: 'auto',
      hidden: false,
    }));
    const rows = pick.sampleRows.map((r) => ({ ...r, pageUrl: '', pageNumber: 1 }));
    return buildTable(rows, columns, { includeDuplicates: true });
  }, [pick]);
  if (!table.rows.length) return null;
  return (
    <section data-testid="sample">
      <h2>First rows</h2>
      <Sheet table={table} label="First rows" />
    </section>
  );
}
