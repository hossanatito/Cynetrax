import { useMemo, type ReactNode } from 'react';
import { buildTable } from '@/core/output';
import type { PickErrorCode, PickFieldState, PickMode, PickState } from '@/shared/contracts';
import type { ColumnView, FieldKind } from '@/shared/types';
import { count } from './format';
import { Button, Icon, NameInput, Notice, Stage, Total } from './parts';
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
    label: 'Pick more',
    help: 'Click another part of an item to add a column.',
  },
  { id: 'remove', label: 'Remove wrong', help: 'Click an outlined item you do not want. Others like it go too.' },
  { id: 'add', label: 'Add missed', help: 'Click an item that should be outlined but is not.' },
];

export function PickStep({
  pick,
  picking,
  mode,
  note,
  site,
  menu,
  extra,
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
  site: string;
  /** Button at the top right. */
  menu: ReactNode;
  /** What else this site offers, below the main action. */
  extra: ReactNode;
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
          <Stage
            title={site}
            titleId="site-name"
            right={menu}
            card={
              <>
                <p>
                  {picking
                    ? 'Move over the page to see what would be picked. Links will not open while you pick.'
                    : 'Click one item on the page, such as a title or a price. Cynetrax finds the others like it.'}
                </p>
                {picking ? (
                  <Button onClick={onCancel} data-testid="cancel-picking">
                    Stop picking
                  </Button>
                ) : (
                  <Button look="primary" onClick={() => onStart('pick')} data-testid="start-picking">
                    Start picking
                  </Button>
                )}
              </>
            }
          >
            <Demo />
            <h1 aria-live="polite">{picking ? 'Click an item on the page' : 'Pick what you want to collect'}</h1>
          </Stage>
          <div className="body">
            {warning}
            {extra}
          </div>
        </div>
      </div>
    );
  }

  const current = MODES.find((m) => m.id === mode) ?? MODES[0]!;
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
              aria-label="Undo"
              title="Undo"
              disabled={!pick.canUndo}
              data-testid="undo"
              onClick={onUndo}
            >
              <Icon name="undo" />
            </button>
          }
          right={menu}
          card={
            <>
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
            </>
          }
        >
          <Total
            n={pick.itemCount}
            unit={pick.itemCount === 1 ? 'item matched' : 'items matched'}
            testid="item-count"
          />
        </Stage>
        <div className="body">
          {warning}
          {extra}
          <section>
            <h2>Columns</h2>
            <ul className="card rows fields" data-testid="columns">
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
      </div>
      <div className="foot">
        <Button onClick={onReset} data-testid="reset">
          Start over
        </Button>
        <Button look="primary" onClick={onDone} disabled={!pick.fields.length} data-testid="done-picking">
          Continue
        </Button>
      </div>
    </div>
  );
}

/** Three items on a page: the pointer picks one title and the others are found. */
function Demo() {
  return (
    <svg className="demo" viewBox="0 0 188 92" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(0 ${i * 32})`}>
          <rect className="demo-soft" x="4" y="2" width="24" height="24" rx="5" />
          <rect className="demo-soft" x="38" y="5" width={[96, 74, 110][i]} height="7" rx="2" />
          <rect className="demo-soft" x="38" y="20" width="42" height="5" rx="2" />
          <rect className={`demo-hit demo-${i + 1}`} x="38" y="5" width={[96, 74, 110][i]} height="7" rx="2" />
          <rect className={`demo-ring demo-${i + 1}`} x="34" y="1" width={[104, 82, 118][i]} height="15" rx="4" />
        </g>
      ))}
      <path className="demo-cursor" d="m118 8 19 8-8 3.4-3.6 8.2L118 8Z" />
    </svg>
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
        <div className="chips">
          {field.companions.map((kind) => (
            <button
              key={kind}
              type="button"
              className="chip"
              data-testid={`companion-${field.id}-${kind}`}
              onClick={() => onCompanion(field.id, kind)}
            >
              <Icon name="plus" size={16} />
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
