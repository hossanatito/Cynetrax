import { createRoot } from 'react-dom/client';
import { createBridge } from '@/bridge';
import { createRunController } from '@/core/runner';
import { openStore } from '@/storage';
import { App, pauseCutOffRuns } from '@/ui';

const bridge = await createBridge();
const store = openStore();
await pauseCutOffRuns(store).catch((e) => console.error(e));
const runs = createRunController({ driver: () => bridge.driver(), store });

createRoot(document.getElementById('root')!).render(<App bridge={bridge} store={store} runs={runs} />);
