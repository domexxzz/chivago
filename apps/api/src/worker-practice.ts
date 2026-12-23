/**
 * The practice server's entry point: chivargo.com's own Worker, plus a way to
 * start again.
 *
 * Deployed only by `practice.wrangler.jsonc`. It wraps `worker.ts` instead of
 * adding a switch to it, so the request that empties a database is not in the
 * live bundle to be switched on by accident. `practice.ts` says the rest.
 */
import live, { ChivagoPilot, type Env } from './worker.ts';
import { openDurableDatabase, type DB } from './db.ts';
import type { DurableStorage } from './do-storage.ts';
import {
  claimBucket, emptyBucket, practiceRefusal, resetAnswer, restoreSignIns, seedPractice, signIns,
  type PracticeSettings, type SignIns,
} from './practice.ts';

interface PracticeEnv extends Omit<Env, 'CHIVAGO'>, PracticeSettings {
  CHIVAGO: DurableObjectNamespace<PracticePilot>;
}

/** Set once the made-up shop is in. `deleteAll` takes it away with everything else. */
const READY_KEY = 'practice:ready';

export interface ResetReport { shopName: string; phones: number; consoles: number; photos: number }

export class PracticePilot extends ChivagoPilot {
  readonly #settings: PracticeSettings;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.#settings = env as unknown as PracticeEnv;
  }

  override async fetch(request: Request): Promise<Response> {
    await this.#ready();
    return super.fetch(request);
  }

  /** Back to the start: every photograph and every row, except who is signed in. */
  async reset(): Promise<ResetReport> {
    await this.#ready();
    // First, because it is the step that can refuse, and nothing is lost yet.
    const photos = await emptyBucket(this.env.UPLOADS);
    return this.ctx.blockConcurrencyWhile(async () => {
      const kept = signIns(this.#open({ migrate: false }), this.#settings.CHIVAGO_PRACTICE_PASSWORD!);
      return { ...await this.#fill(kept), photos };
    });
  }

  async #ready(): Promise<void> {
    if (await this.ctx.storage.get(READY_KEY)) return;
    await this.ctx.blockConcurrencyWhile(async () => {
      // Two requests can both find it missing; the second waits here and finds it done.
      if (await this.ctx.storage.get(READY_KEY)) return;
      await claimBucket(this.env.UPLOADS);
      await this.#fill({ phones: [], consoles: [] });
    });
  }

  /** The adapter holds no state of its own, so a second handle on this storage is the same database. */
  #open(opts: { migrate: boolean }): DB {
    return openDurableDatabase(this.ctx.storage as unknown as DurableStorage, opts);
  }

  /** Empties the storage first, so a start that broke halfway is finished by trying again. */
  async #fill(kept: SignIns): Promise<{ shopName: string; phones: number; consoles: number }> {
    await this.ctx.storage.deleteAll();
    const db = this.#open({ migrate: true });
    // Also plants the island's landmarks, as every boot of the live server does.
    const { useDatabase } = await import('./server.ts');
    useDatabase(db);
    const { shopName } = seedPractice(db, this.#settings.CHIVAGO_PRACTICE_PASSWORD!);
    const restored = restoreSignIns(db, kept);
    await this.ctx.storage.put(READY_KEY, true);
    // `deleteAll` took the alarm too, and the sweeps book the next one only when one runs.
    await this.ctx.storage.setAlarm(Date.now() + 1_000);
    return { shopName, ...restored };
  }
}

export default {
  async fetch(request: Request, env: PracticeEnv, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const refusal = practiceRefusal(env, url.hostname);
    if (refusal) return new Response(`ChivarGo practice server is not ready. ${refusal}\n`, { status: 503 });
    if (url.pathname === '/practice/reset') {
      return resetAnswer(request, env.CHIVAGO_PRACTICE_KEY!, () => env.CHIVAGO.getByName('pilot').reset());
    }
    return live.fetch(request, env as unknown as Env, ctx);
  },
  scheduled: (controller: ScheduledController, env: PracticeEnv): Promise<void> => live.scheduled(controller, env as unknown as Env),
};
