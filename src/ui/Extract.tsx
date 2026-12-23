import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ActiveSite,
  Bridge,
  FrameNotice,
  PickMode,
  PickState,
} from '@/shared/contracts';
import type { NextCandidate, Recipe, RunRecord } from '@/shared/types';
import type { Store } from './App';
import { count, limitsText, nextName, when } from './format';
import { EMPTY_LIMITS, readLimits, type LimitDraft } from './limits';
import { NextStep } from './NextStep';
import { Button, MenuButton, Notice } from './parts';
import { PickStep } from './PickStep';
import { RunView } from './RunView';
import { asPaused, runsHeldAnywhere, useSession, type RunSession } from './session';

const UNREACHABLE = 'Cynetrax could not reach the page. Reload it and try again.';
const STEPS = ['Items', 'Next page', 'Run', 'Export'];

/** Where the picks were made. They are only good there. */
interface PickPlace {
  tabId: number;
  hostname?: string;
  url: string;
}

export function Extract({
  bridge,
  store,
  session,
  site,
  recipes,
  onRunRecipe,
  onResume,
  onRecipesChanged,
}: {
  bridge: Bridge;
  store: Store;
  session: RunSession;
  site: ActiveSite | null;
  recipes: Recipe[];
  onRunRecipe: (r: Recipe, startUrl?: string) => void;
  onResume: (r: RunRecord, opts?: { acceptLowMatch?: boolean }) => void;
  onRecipesChanged: () => void;
}) {
  const view = useSession(session);
  const [step, setStep] = useState<'pick' | 'next'>('pick');
  const [pick, setPick] = useState<PickState | null>(null);
  const [mode, setMode] = useState<PickMode>('pick');
  const [picking, setPicking] = useState(false);
  const [place, setPlace] = useState<PickPlace | null>(null);
  const [note, setNote] = useState('');
  const [candidates, setCandidates] = useState<NextCandidate[] | null>(null);
  const [chosen, setChosen] = useState<NextCandidate | null>(null);
  const [nextNote, setNextNote] = useState('');
  const [draft, setDraft] = useState<LimitDraft>(EMPTY_LIMITS);
  const siteRef = useRef(site);
  siteRef.current = site;

  const forget = useCallback(() => {
    setStep('pick');
    setPick(null);
    setPicking(false);
    setMode('pick');
    setPlace(null);
    setCandidates(null);
    setChosen(null);
    setNextNote('');
  }, []);

  /** Runs a page action and turns a failure into one plain sentence. */
  const attempt = useCallback(async <T,>(work: Promise<T>): Promise<T | undefined> => {
    setNote('');
    try {
      return await work;
    } catch (e) {
      console.error(e);
      setNote(UNREACHABLE);
      return undefined;
    }
  }, []);

  useEffect(() => {
    const offs = [
      bridge.on('pick', setPick),
      bridge.on('nextPicked', (c) => {
        if (!c) {
          setNextNote('That cannot be used to reach the next page. Pick another button or link.');
          return;
        }
        setPicking(false);
        setNextNote('');
        setCandidates((list) => [c, ...(list ?? []).filter((o) => !sameControl(o, c))]);
        setChosen(c);
        void bridge
          .stopPicking({ keepOutlines: true })
          .then(() => bridge.showNext(c.spec))
          .catch(() => {});
      }),
      bridge.on('pickEnded', ({ reason }) => {
        setPicking(false);
        if (reason === 'page-left') {
          forget();
          setNote('The page changed, so the picks on it are gone. Pick again on this page.');
        }
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [bridge, forget]);

  // A new site in the same tab: the old picks cannot match anything there.
  useEffect(() => {
    if (!place || !site?.hostname || site.tabId !== place.tabId) return;
    if (place.hostname && site.hostname !== place.hostname && !view.active) {
      forget();
      setNote('The tab went to another site, so the picks are gone. Pick again on this page.');
    }
  }, [site, place, view.active, forget]);

  const startPicking = async (m: PickMode) => {
    const here = siteRef.current;
    setMode(m);
    setNextNote('');
    const state = await attempt(bridge.startPicking(m));
    if (!state) return setPicking(false);
    setPicking(true);
    if (m !== 'next') setPick(state);
    if (here?.url) setPlace((p) => (m === 'next' && p ? p : { tabId: here.tabId, hostname: here.hostname, url: here.url! }));
  };

  const change = async (work: Promise<PickState>) => {
    const state = await attempt(work);
    if (state) setPick(state);
  };

  const choose = (c: NextCandidate) => {
    setChosen(c);
    const outlined = c.spec.locators.length ? c.spec : null;
    bridge.showNext(outlined).catch(() => {});
  };

  const donePicking = async () => {
    if (!pick?.pattern) return;
    const here = siteRef.current;
    // In-page navigation may have changed the address since the first pick.
    if (here?.url && here.tabId === place?.tabId) setPlace({ ...place, url: here.url });
    setPicking(false);
    setStep('next');
    setCandidates(null);
    setChosen(null);
    await bridge.stopPicking({ keepOutlines: true }).catch(() => {});
    const found = (await attempt(bridge.findNext(pick.pattern))) ?? [];
    setCandidates(found);
    if (found[0]) choose(found[0]);
  };

  const start = () => {
    const { limits, delay, errors } = readLimits(draft);
    if (!pick?.pattern || !chosen || !place || Object.keys(errors).length) return;
    const started = session.start({
      startUrl: place.url,
      pattern: pick.pattern,
      next: chosen.spec,
      limits: chosen.spec.type === 'none' ? { maxRows: limits.maxRows } : limits,
      delay,
    });
    if (started) forget();
  };

  const startOver = async () => {
    session.close();
    forget();
    setNote('');
    setDraft(EMPTY_LIMITS);
    await bridge.resetPick().catch(() => {});
    await bridge.stopPicking().catch(() => {});
  };

  if (view.run || view.active) {
    const lost = view.run?.status === 'paused' && !view.active && view.run.rowCount === 0;
    return (
      <>
        <Steps at={view.active || view.run?.status !== 'done' ? 2 : 3} />
        <RunView
          store={store}
          session={session}
          view={view}
          onResume={onResume}
          bridge={bridge}
          onRecipesChanged={onRecipesChanged}
          onStartOver={startOver}
          onPickAgain={async () => {
            // A run that never saved a row is of no use in History.
            if (lost && view.run) await store.deleteRun(view.run.id).catch(() => {});
            await startOver();
            await startPicking('pick');
          }}
        />
      </>
    );
  }

  if (!site) return <div className="view" aria-busy="true" />;

  const elsewhere = !!place && !!pick?.itemCount && site.tabId !== place.tabId;
  if (elsewhere) {
    return (
      <>
        <Steps at={step === 'pick' ? 0 : 1} />
        <div className="view">
          <div className="scroll">
            <h1>Your picks are in another tab</h1>
            <p>Go back to the tab with {place.hostname} to carry on, or start again in this one.</p>
            <div className="actions">
              <Button onClick={startOver} data-testid="start-here">
                Start again here
              </Button>
            </div>
          </div>
        </div>
      </>
    );
  }

  if (!site.hasAccess) return <Access bridge={bridge} site={site} onError={setNote} note={note} />;

  return (
    <>
      <SiteBar bridge={bridge} site={site} />
      <Steps at={step === 'pick' ? 0 : 1} onBack={step === 'next' ? () => setStep('pick') : undefined} />
      {step === 'pick' ? (
        <PickStep
          pick={pick}
          picking={picking}
          mode={mode}
          note={note}
          before={
            <>
              <FrameNotices bridge={bridge} site={site} />
              {!picking && !pick?.itemCount && (
                <>
                  <Unfinished store={store} site={site} onResume={onResume} onOpen={(r) => session.open(r.id)} />
                  <SiteRecipes site={site} recipes={recipes} onRun={onRunRecipe} />
                </>
              )}
            </>
          }
          onStart={startPicking}
          onCancel={() => {
            setPicking(false);
            void bridge.stopPicking().catch(() => {});
          }}
          onDone={donePicking}
          onUndo={() => change(bridge.undoPick())}
          onReset={() => change(bridge.resetPick())}
          onRename={(id, name) => change(bridge.renameField(id, name))}
          onRemove={(id) => change(bridge.removeField(id))}
          onCompanion={(id, kind) => change(bridge.addCompanion(id, kind))}
        />
      ) : (
        <NextStep
          candidates={candidates}
          chosen={chosen}
          picking={picking}
          note={nextNote || note}
          draft={draft}
          onDraft={setDraft}
          onChoose={choose}
          onPickMyself={() => startPicking('next')}
          onCancelPick={() => {
            setPicking(false);
            void bridge
              .stopPicking({ keepOutlines: true })
              .then(() => bridge.showNext(chosen?.spec.locators.length ? chosen.spec : null))
              .catch(() => {});
          }}
          onBack={() => {
            setStep('pick');
            void bridge.showNext(null).catch(() => {});
            void startPicking('pick');
          }}
          onStart={start}
        />
      )}
    </>
  );
}

function sameControl(a: NextCandidate, b: NextCandidate): boolean {
  return a.spec.type === b.spec.type && a.spec.locators[0] === b.spec.locators[0];
}

function Steps({ at, onBack }: { at: number; onBack?: () => void }) {
  return (
    <ol className="steps" aria-label="Progress">
      {STEPS.map((s, i) => (
        <li key={s} className={i < at ? 'done' : ''} aria-current={i === at ? 'step' : undefined}>
          {onBack && i === at - 1 ? (
            <button type="button" onClick={onBack} title={`Back to ${s.toLowerCase()}`}>
              {s}
            </button>
          ) : (
            <span>{s}</span>
          )}
        </li>
      ))}
    </ol>
  );
}

function SiteBar({ bridge, site }: { bridge: Bridge; site: ActiveSite }) {
  return (
    <div className="site-bar">
      <span className="site-name" title={site.url} data-testid="site-name">
        {site.hostname}
      </span>
      <MenuButton
        label={`Access to ${site.hostname}`}
        testid="site-menu"
        items={[
          {
            label: 'Remove access to this site',
            testid: 'remove-access',
            onSelect: () => void bridge.removeAccess(site.originPattern!).catch(() => {}),
          },
        ]}
      />
    </div>
  );
}

function Access({
  bridge,
  site,
  note,
  onError,
}: {
  bridge: Bridge;
  site: ActiveSite;
  note: string;
  onError: (s: string) => void;
}) {
  if (site.unsupported) {
    return (
      <div className="view">
        <div className="scroll intro">
          <h1>Cynetrax cannot work on this page</h1>
          <p data-testid="unsupported">
            Browser pages, extension stores and PDF files are closed to extensions. Open a normal web page to start.
          </p>
        </div>
      </div>
    );
  }
  if (!site.url || !site.originPattern) {
    return (
      <div className="view">
        <div className="scroll intro">
          <h1>Choose a page</h1>
          <p data-testid="no-page">Click the Cynetrax toolbar button on the page you want.</p>
        </div>
      </div>
    );
  }
  return (
    <div className="view">
      <div className="scroll intro">
        <h1>Collect data from {site.hostname}</h1>
        <p>
          Cynetrax needs your permission to read this site. What it reads stays on this device, and you can remove
          access at any time.
        </p>
        {note && (
          <Notice tone="warn">
            <p>{note}</p>
          </Notice>
        )}
        <div className="actions">
          <Button
            look="primary"
            data-testid="grant-access"
            onClick={() => {
              bridge.requestAccess(site.originPattern!).then(
                (ok) => onError(ok ? '' : 'Access was not given. Press the button again and choose Allow.'),
                () => onError('The browser could not ask for access. Try again.'),
              );
            }}
          >
            Allow access to this site
          </Button>
        </div>
      </div>
    </div>
  );
}

function FrameNotices({ bridge, site }: { bridge: Bridge; site: ActiveSite }) {
  const [frames, setFrames] = useState<FrameNotice[]>([]);
  useEffect(() => {
    let live = true;
    bridge.blockedFrames().then(
      (f) => live && setFrames(f),
      () => live && setFrames([]),
    );
    return () => {
      live = false;
    };
  }, [bridge, site]);
  if (!frames.length) return null;
  return (
    <Notice
      testid="frame-notice"
      actions={frames.map((f) => (
        <Button
          key={f.originPattern}
          data-testid="grant-frame"
          onClick={() => {
            void bridge.requestAccess(f.originPattern).then(
              (ok) => ok && setFrames((all) => all.filter((o) => o !== f)),
              () => {},
            );
          }}
        >
          Allow {f.hostname}
        </Button>
      ))}
    >
      <p>
        Part of this page comes from {frames.length === 1 ? 'another site' : 'other sites'}. Allow access only if what
        you want is in that part.
      </p>
    </Notice>
  );
}

function SiteRecipes({
  site,
  recipes,
  onRun,
}: {
  site: ActiveSite;
  recipes: Recipe[];
  onRun: (r: Recipe) => void;
}) {
  const here = recipes.filter((r) => r.site === site.hostname);
  if (!here.length) return null;
  return (
    <section data-testid="site-recipes">
      <h2>Saved for this site</h2>
      <ul className="list">
        {here.map((r) => (
          <li key={r.id}>
            <div className="list-main">
              <strong>{r.name}</strong>
              <small>
                {nextName(r.next.type)}, {limitsText(r.limits)}
              </small>
            </div>
            <Button data-testid={`recipe-run-${r.id}`} onClick={() => onRun(r)}>
              Run
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The newest run on this site that was cut off, so it can be picked up from here. */
function Unfinished({
  store,
  site,
  onResume,
  onOpen,
}: {
  store: Store;
  site: ActiveSite;
  onResume: (r: RunRecord) => void;
  onOpen: (r: RunRecord) => void;
}) {
  const [run, setRun] = useState<RunRecord | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.all([store.listRuns(), runsHeldAnywhere()]).then(([all, held]) => {
      const cut = all.find((r) => r.site === site.hostname && r.status !== 'done' && !held.has(r.id));
      if (live) setRun(cut ? asPaused(cut) : null);
    });
    return () => {
      live = false;
    };
  }, [store, site.hostname]);
  if (!run || run.pauseReason === 'low-match') return null;
  return (
    <Notice
      testid="unfinished"
      actions={
        <>
          <Button data-testid="resume-unfinished" onClick={() => onResume(run)}>
            Resume
          </Button>
          <Button look="quiet" onClick={() => onOpen(run)}>
            See rows
          </Button>
        </>
      }
    >
      <p>
        A run on this site stopped partway, with {count(run.uniqueRowCount, 'row')} saved.
      </p>
      <small>{when(run.updatedAt)}</small>
    </Notice>
  );
}
