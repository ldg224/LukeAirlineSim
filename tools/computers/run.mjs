// node tools/computers/run.mjs <folder with the game> [write]     Without write it only says what it would do.
// LAS_KEY is the service account. LAS_FAKE is the address of the stand-in store instead (http://127.0.0.1:<port>/fake/v1), and then no key is used.
import { openGame, run } from './job.mjs'; import { storeFor, tokenFrom } from './store.mjs';
const [folder, write] = process.argv.slice(2), game = await openGame(folder), fake = process.env.LAS_FAKE;
await run({ game, store: fake ? storeFor('fake', 'job', fake) : storeFor(game.online.project, await tokenFrom(JSON.parse(process.env.LAS_KEY))), write: write === 'write', ...(process.env.LAS_NOW && fake && { now: Number(process.env.LAS_NOW) }) });
