// The airline's own rewards program. What this can plug into is listed at the top of sim/systems.js.
import { endWeek, isUsableProgram, rewardTimes } from '../rewards.js';
import { airportOf } from '../demand.js';
import { localAt, weekday, WEEK } from '../clock.js';

const real = Number.isFinite;
export const rewards = {
  data: ['rewards'],
  fill: (world, save, mine) => ({ program: null, weeks: [], due: null, ...mine }),
  usable: (world, { program, weeks, due }) => (!program || (isUsableProgram(world, program) && [program.from, program.members, program.felt, program.owed].every((x) => real(x) && x >= 0) && (program.closes === undefined || (real(program.closes) && real(program.left))))) && Array.isArray(weeks) && weeks.every((w) => [w.day, w.members, w.strength, w.owed, w.cost, w.flew].every(real)) && (!due || (real(due.at) && real(due.amount))),
  sway: (world, save, { from, to }) => (save.rewards?.program ? { times: rewardTimes(world, save, from, to) } : null),
  daily(world, save, at, out) {
    const day = localAt(at, airportOf(world, save.airline.home).zone).day; if (!save.rewards?.program || weekday(day) !== WEEK[0]) return;
    const { over } = endWeek(world, save, day, at); if (over) out.tell('closed', { name: over });
  },
  // Monday's bill is worked out just before it is paid. Until then the last one is the best guess.
  bills(world, save, at) {
    const mine = save.rewards; if (mine?.due?.at === at) return [{ bill: 'rewards', amount: mine.due.amount }];
    return mine?.program && weekday(localAt(at, airportOf(world, save.airline.home).zone).day) === WEEK[0] && at > (mine.due?.at ?? 0) ? [{ bill: 'rewards', amount: mine.due?.amount ?? world.rewards.weekly }] : [];
  },
  tells: { closed: (world, save, note) => ({ title: 'Rewards Program Closed', text: `${note.name} has closed, and its members have used their last points.`, page: 'rewards' }) },
};
