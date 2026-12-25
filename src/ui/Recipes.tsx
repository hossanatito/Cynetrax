import { useMemo, useRef, useState } from 'react';
import { recipeFileName, recipeFromFile, recipeToFile } from '@/storage';
import type { ActiveSite } from '@/shared/contracts';
import type { Recipe } from '@/shared/types';
import type { Store } from './App';
import { saveFile } from './files';
import { count, limitsText, nextName, sameAddress, when } from './format';
import { Button, ConfirmDelete, Icon, MenuButton, NameInput, Notice, PlaceBar } from './parts';

export function Recipes({
  store,
  site,
  recipes,
  busy,
  onRun,
  onChanged,
}: {
  store: Store;
  site: ActiveSite | null;
  /** null while loading. */
  recipes: Recipe[] | null;
  /** A run is going on, so no other can start. */
  busy: boolean;
  onRun: (r: Recipe, startUrl?: string) => void;
  onChanged: () => Promise<void>;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [said, setSaid] = useState('');
  const [error, setError] = useState('');
  const [renaming, setRenaming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  const groups = useMemo(() => {
    const here = (recipes ?? []).filter((r) => r.site === site?.hostname);
    const others = (recipes ?? []).filter((r) => r.site !== site?.hostname);
    return [
      { title: 'This site', items: here },
      { title: here.length ? 'Other sites' : 'All recipes', items: others },
    ].filter((g) => g.items.length);
  }, [recipes, site?.hostname]);

  const importFile = async (f: File) => {
    setSaid('');
    setError('');
    if (f.size > 1_000_000) return setError('This file is too large to be a recipe.');
    const read = recipeFromFile(await f.text());
    if (!read.ok) return setError(`${f.name} was not imported. ${read.error}`);
    try {
      await store.saveRecipe(read.recipe);
      await onChanged();
      setSaid(`Imported “${read.recipe.name}”. It has not run yet, so check the site before you run it.`);
    } catch (e) {
      console.error(e);
      setError('The recipe could not be saved. Check that this device has free space.');
    }
  };

  if (!recipes) return <div className="view" aria-busy="true" />;
  return (
    <div className="view">
      <div className="scroll">
        <PlaceBar
          title="Recipes"
          right={
            <button
              type="button"
              className="bar-btn"
              title="Import a recipe file"
              data-testid="import-recipe"
              onClick={() => file.current?.click()}
            >
              <Icon name="import" size={18} />
              Import
            </button>
          }
        />
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          hidden
          data-testid="recipe-file"
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            // Cleared so that choosing the same file again works.
            e.currentTarget.value = '';
            if (f) void importFile(f);
          }}
        />
        <div className="body">
          {error && (
            <Notice tone="warn" testid="import-error">
              <p>{error}</p>
            </Notice>
          )}
          <p role="status" className="said" data-testid="recipes-status">
            {said}
          </p>
          {busy && <p className="hint">A run is going on. Recipes can run once it has ended or paused.</p>}
          {!groups.length && (
            <div className="card blank">
              <Icon name="saved" size={26} />
              <p data-testid="no-recipes">
                Nothing saved yet. After a run, save it as a recipe to collect the same data again in one click.
              </p>
            </div>
          )}
          {groups.map((g) => (
            <section key={g.title}>
              <h2>{g.title}</h2>
              <ul className="card rows list" data-testid="recipe-list">
                {g.items.map((r) => (
                  <li key={r.id} data-testid={`recipe-${r.id}`}>
                    {deleting === r.id ? (
                      <ConfirmDelete
                        onKeep={() => setDeleting(null)}
                        onDelete={async () => {
                          await store.deleteRecipe(r.id);
                          setDeleting(null);
                          await onChanged();
                        }}
                      >
                        Delete the recipe “{r.name}”? Rows from its past runs stay in History.
                      </ConfirmDelete>
                    ) : (
                      <>
                        <div className="list-main">
                          {renaming === r.id ? (
                            <Rename
                              value={r.name}
                              onDone={async (name) => {
                                setRenaming(null);
                                if (!name) return;
                                await store.saveRecipe({ ...r, name, updatedAt: Date.now() });
                                await onChanged();
                              }}
                            />
                          ) : (
                            <strong>{r.name}</strong>
                          )}
                          <small>{r.site}</small>
                          <small>
                            {count(r.pattern.fields.length, 'column')}, {nextName(r.next.type).toLowerCase()},{' '}
                            {limitsText(r.limits)}
                          </small>
                          {r.lastRunAt && <small>Last run {when(r.lastRunAt)}</small>}
                        </div>
                        <Button disabled={busy} onClick={() => onRun(r)} data-testid={`recipe-run-${r.id}`}>
                          Run
                        </Button>
                        <MenuButton
                          label={`More for ${r.name}`}
                          testid={`recipe-menu-${r.id}`}
                          items={[
                            ...(site?.url && site.hostname === r.site && !sameAddress(site.url, r.startUrl)
                              ? [
                                  {
                                    label: 'Run on the page now open',
                                    testid: 'recipe-run-here',
                                    disabled: busy,
                                    onSelect: () => onRun(r, site.url),
                                  },
                                ]
                              : []),
                            { label: 'Rename', testid: 'recipe-rename', onSelect: () => setRenaming(r.id) },
                            {
                              label: 'Export as a file',
                              testid: 'recipe-export',
                              onSelect: () => {
                                setSaid('');
                                setError('');
                                saveFile(recipeFileName(r), () => recipeToFile(r), 'application/json', 'json').then(
                                  (name) => name && setSaid(`Saved ${name}`),
                                  (e: unknown) => {
                                    console.error(e);
                                    setError('The recipe file could not be saved. Try again.');
                                  },
                                );
                              },
                            },
                            {
                              label: 'Delete',
                              danger: true,
                              testid: 'recipe-delete',
                              onSelect: () => setDeleting(r.id),
                            },
                          ]}
                        />
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

function Rename({ value, onDone }: { value: string; onDone: (name: string | null) => void }) {
  return (
    <span
      onBlur={(e) => {
        const next = (e.target as HTMLInputElement).value.trim();
        if (!next || next === value) onDone(null);
      }}
    >
      <NameInput autoFocus value={value} label="Recipe name" testid="recipe-new-name" onSave={onDone} />
    </span>
  );
}
