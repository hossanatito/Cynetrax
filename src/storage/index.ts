import { openDB } from 'idb';
import type { DBSchema, IDBPDatabase } from 'idb';
import type { RecipeStore, RunStore } from '@/shared/contracts';
import type { Recipe, RunRecord, StoredRow } from '@/shared/types';

export * from './recipes';

const VERSION = 1;

interface Schema extends DBSchema {
  runs: { key: string; value: RunRecord };
  rows: { key: [string, number]; value: StoredRow };
  recipes: { key: string; value: Recipe };
}

/** Every row of one run. */
const rowsOf = (runId: string) => IDBKeyRange.bound([runId, 0], [runId, Infinity]);

export function openStore(dbName = 'cynetrax'): RunStore & RecipeStore {
  let connection: Promise<IDBPDatabase<Schema>> | null = null;

  function db(): Promise<IDBPDatabase<Schema>> {
    connection ??= connect().catch((error: unknown) => {
      connection = null;
      if (error instanceof DOMException && error.name === 'VersionError') {
        throw new Error('Cynetrax was updated. Close this panel and open it again.');
      }
      throw error;
    });
    return connection;
  }

  function connect(): Promise<IDBPDatabase<Schema>> {
    return openDB<Schema>(dbName, VERSION, {
      upgrade(database, oldVersion) {
        // One step per version, so any older database passes through all of them.
        if (oldVersion < 1) {
          database.createObjectStore('runs', { keyPath: 'id' });
          database.createObjectStore('rows', { keyPath: ['runId', 'seq'] });
          database.createObjectStore('recipes', { keyPath: 'id' });
        }
      },
      blocked() {
        console.warn('Cynetrax: waiting for another Cynetrax panel to release the database.');
      },
      blocking(_current, _blocked, event) {
        // A newer version wants to upgrade: let go, and reconnect on the next use.
        connection = null;
        (event.target as IDBDatabase).close();
      },
      terminated() {
        connection = null;
      },
    });
  }

  return {
    async createRun(run) {
      await (await db()).add('runs', run);
    },

    async savePage(run, rows) {
      const tx = (await db()).transaction(['runs', 'rows'], 'readwrite');
      // Handled here too, because the code below can fail before awaiting these.
      tx.done.catch(() => undefined);
      const writes: Promise<unknown>[] = [];
      const write = (request: Promise<unknown>) => {
        request.catch(() => undefined);
        writes.push(request);
      };
      try {
        const current = await tx.objectStore('runs').get(run.id);
        if (!current) throw new Error('This run no longer exists.');
        const rowStore = tx.objectStore('rows');
        // The user can change the preview while the run goes on, so these two
        // are never taken from the runner's copy.
        const { columns, includeDuplicates } = current;
        write(tx.objectStore('runs').put({ ...run, columns, includeDuplicates }));
        // `add` fails on a row number in use, so two panels cannot overwrite each other.
        for (const row of rows) write(rowStore.add(row));
        await Promise.all(writes);
        await tx.done;
      } catch (error) {
        try {
          tx.abort();
        } catch {
          // Already aborted by the failed request.
        }
        throw error;
      }
    },

    async updateRun(id, patch) {
      const tx = (await db()).transaction('runs', 'readwrite');
      const current = await tx.store.get(id);
      if (!current) {
        await tx.done;
        throw new Error('This run no longer exists.');
      }
      const updated: RunRecord = { ...current, ...patch, id };
      await tx.store.put(updated);
      await tx.done;
      return updated;
    },

    async getRun(id) {
      return (await db()).get('runs', id);
    },

    async listRuns() {
      const runs = await (await db()).getAll('runs');
      return runs.sort((a, b) => b.createdAt - a.createdAt);
    },

    async getRows(runId) {
      return (await db()).getAll('rows', rowsOf(runId));
    },

    async deleteRun(id) {
      const tx = (await db()).transaction(['runs', 'rows'], 'readwrite');
      await Promise.all([
        tx.objectStore('runs').delete(id),
        tx.objectStore('rows').delete(rowsOf(id)),
        tx.done,
      ]);
    },

    async clearRuns(keep = []) {
      const tx = (await db()).transaction(['runs', 'rows'], 'readwrite');
      const runs = tx.objectStore('runs');
      const rows = tx.objectStore('rows');
      if (!keep.length) {
        await Promise.all([runs.clear(), rows.clear(), tx.done]);
        return;
      }
      const ids = (await runs.getAllKeys()).filter((id) => !keep.includes(id));
      await Promise.all([...ids.flatMap((id) => [runs.delete(id), rows.delete(rowsOf(id))]), tx.done]);
    },

    async saveRecipe(recipe) {
      await (await db()).put('recipes', recipe);
    },

    async getRecipe(id) {
      return (await db()).get('recipes', id);
    },

    async listRecipes(site) {
      const recipes = await (await db()).getAll('recipes');
      return recipes
        .filter((r) => site === undefined || r.site === site)
        .sort((a, b) => b.updatedAt - a.updatedAt);
    },

    async deleteRecipe(id) {
      await (await db()).delete('recipes', id);
    },
  };
}
