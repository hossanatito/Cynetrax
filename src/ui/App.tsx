import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ActiveSite, Bridge, RecipeStore, RunController, RunStore } from '@/shared/contracts';
import type { Recipe, RunRecord } from '@/shared/types';
import { configFromRecipe } from '@/storage';
import { Extract } from './Extract';
import { originPatternOf } from './format';
import { History } from './History';
import { Icon, Notice } from './parts';
import { Recipes } from './Recipes';
import { RecipeSetup } from './RecipeSetup';
import { RunSession, useSession } from './session';
import './styles.css';

export type Store = RunStore & RecipeStore;

const TABS = [
  { id: 'extract', label: 'Extract', icon: 'pick' },
  { id: 'recipes', label: 'Recipes', icon: 'saved' },
  { id: 'history', label: 'History', icon: 'past' },
] as const;
type TabId = (typeof TABS)[number]['id'];

export function App({ bridge, store, runs }: { bridge: Bridge; store: Store; runs: RunController }) {
  const session = useMemo(() => new RunSession(runs, store), [runs, store]);
  const view = useSession(session);
  const [tab, setTab] = useState<TabId>('extract');
  const [site, setSite] = useState<ActiveSite | null>(null);
  const [recipes, setRecipes] = useState<Recipe[] | null>(null);
  const [problem, setProblem] = useState('');
  /** The recipe about to run, while its settings are checked. */
  const [preparing, setPreparing] = useState<{ recipe: Recipe; startUrl: string } | null>(null);
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});

  useEffect(() => {
    let newer = false;
    const off = bridge.on('site', (s) => {
      newer = true;
      setSite(s);
    });
    void bridge.getSite().then((s) => !newer && setSite(s));
    return off;
  }, [bridge]);

  useEffect(() => {
    const onHide = () => session.pause('panel-closed');
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, [session]);

  const loadRecipes = useCallback(async () => setRecipes(await store.listRecipes()), [store]);
  useEffect(() => void loadRecipes(), [loadRecipes, view.active]);

  /** Asks for access first, inside the click, because browsers refuse it any later. */
  const withAccess = (url: string, then: () => unknown) => {
    setProblem('');
    const pattern = originPatternOf(url);
    if (!pattern) return setProblem('This address cannot be opened.');
    bridge
      .requestAccess(pattern)
      .then((ok) => {
        if (!ok) return setProblem('Cynetrax needs access to the site to do this. Try again and choose Allow.');
        return then();
      })
      .catch((e) => {
        console.error(e);
        setProblem('That did not work. Reload the page and try again.');
      });
  };

  /** Run on a recipe first shows what can change before it runs. */
  const runRecipe = (recipe: Recipe, startUrl = recipe.startUrl) => {
    setProblem('');
    setPreparing({ recipe, startUrl });
    setTab('recipes');
  };

  const startRecipe = (edited: Recipe, remember: boolean) => {
    if (view.active || !preparing) return;
    const { recipe, startUrl } = preparing;
    withAccess(startUrl, async () => {
      const changed = (['limits', 'delay', 'columns'] as const).some(
        (key) => JSON.stringify(edited[key]) !== JSON.stringify(recipe[key]),
      );
      if (remember && changed) {
        try {
          await store.saveRecipe({ ...edited, updatedAt: Date.now() });
          await loadRecipes();
        } catch (e) {
          console.error(e);
        }
      }
      await bridge.stopPicking().catch(() => {});
      if (session.start({ ...configFromRecipe(edited), startUrl })) {
        setPreparing(null);
        setTab('extract');
      }
    });
  };

  const openRun = async (run: RunRecord) => {
    await session.open(run.id);
    setTab('extract');
  };

  const resumeRun = (run: RunRecord, opts?: { acceptLowMatch?: boolean }) =>
    withAccess(run.startUrl, () => {
      session.resume(run.id, opts);
      setTab('extract');
    });

  return (
    <div className="app">
      {problem && (
        <div className="app-problem">
          <Notice tone="warn" testid="problem">
            <p>{problem}</p>
          </Notice>
        </div>
      )}

      {/* Extract stays in place while the other tabs show, so picks are not lost. */}
      <main id="place-extract" role="tabpanel" aria-labelledby="tab-extract" hidden={tab !== 'extract'}>
        <Extract
          bridge={bridge}
          store={store}
          session={session}
          site={site}
          recipes={recipes ?? []}
          onRunRecipe={runRecipe}
          onResume={resumeRun}
          onRecipesChanged={loadRecipes}
        />
      </main>
      {tab === 'recipes' && (
        <main id="place-recipes" role="tabpanel" aria-labelledby="tab-recipes">
          {preparing ? (
            <RecipeSetup
              key={`${preparing.recipe.id} ${preparing.startUrl}`}
              recipe={preparing.recipe}
              startUrl={preparing.startUrl}
              busy={view.active}
              onRun={startRecipe}
              onCancel={() => setPreparing(null)}
            />
          ) : (
            <Recipes
              store={store}
              site={site}
              recipes={recipes}
              busy={view.active}
              onRun={runRecipe}
              onChanged={loadRecipes}
            />
          )}
        </main>
      )}
      {tab === 'history' && (
        <main id="place-history" role="tabpanel" aria-labelledby="tab-history">
          <History
            store={store}
            session={session}
            onOpen={openRun}
            onResume={resumeRun}
            onShowCurrent={() => setTab('extract')}
          />
        </main>
      )}

      <div
        className="nav"
        role="tablist"
        aria-label="Cynetrax"
        onKeyDown={(e) => {
          const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
          if (!step) return;
          const i = TABS.findIndex((t) => t.id === tab);
          const next = TABS[(i + step + TABS.length) % TABS.length]!.id;
          setTab(next);
          tabRefs.current[next]?.focus();
        }}
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            ref={(el) => {
              tabRefs.current[t.id] = el;
            }}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-controls={`place-${t.id}`}
            aria-selected={tab === t.id}
            tabIndex={tab === t.id ? 0 : -1}
            data-testid={`tab-${t.id}`}
            onClick={() => setTab(t.id)}
          >
            <span className="nav-icon">
              <Icon name={t.icon} size={22} />
              {t.id === 'extract' && view.active && tab !== 'extract' && (
                <span className="live-dot" title="A run is going on" />
              )}
            </span>
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );
}
