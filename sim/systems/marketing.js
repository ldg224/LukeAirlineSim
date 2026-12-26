// Campaigns and image. What this can plug into is listed at the top of sim/systems.js.
import { newMarketing, brandTimes, advertise, endWeek, endCampaign, weeksGone } from '../marketing.js';
import { airportOf } from '../demand.js';
import { localAt, weekday, WEEK } from '../clock.js';

const real = Number.isFinite, whole = Number.isInteger, ends = (c, day) => day > c.from && !((day - c.from) % WEEK.length);
export const nameOf = (world, c) => (c.at ? airportOf(world, c.at).city : c.region ? world.marketing.regions.find((r) => r.id === c.region).name : world.region.countries[c.country]);
export const marketing = {
  data: ['marketing', 'countries'],
  // An airline from before this is known the usual amount wherever it flies, so it goes on making the same money.
  fill: (world, save, mine) => ({ ...newMarketing(world, save), ...mine }),
  // past is missing from an airline saved before finished campaigns were kept. This runs before fill, so it has to be let through.
  usable: (world, mine) => Boolean(mine.image) && Object.values(mine.image).every(real) && Array.isArray(mine.history) && mine.history.every((h) => real(h.day) && real(h.whole)) && Boolean(mine.known) && Object.values(mine.known).every((x) => real(x.points) && whole(x.idle)) && whole(mine.nextId)
    && Array.isArray(mine.campaigns) && mine.campaigns.every((c) => [c.id, c.from, c.weeks].every(whole) && real(c.weekly) && c.weekly > 0 && (c.at ? Boolean(airportOf(world, c.at)) && real(c.km) : c.region ? world.marketing.regions.some((r) => r.id === c.region) : Boolean(world.region.countries[c.country]))) && (mine.past ?? []).every((c) => [c.from, c.until, c.weeks].every(whole) && real(c.weekly) && real(c.paid)),
  sway: (world, save, { from, to, craft }) => (save.marketing ? { times: brandTimes(world, save, from, to, craft) } : null),
  daily(world, save, at, out) {
    const mine = (save.marketing ??= newMarketing(world, save)), day = localAt(at, airportOf(world, save.airline.home).zone).day; let moved = false;
    // The slow weekly change is felt by flights that go on sale afterwards. A week of adverts is felt straight away.
    // The first week is paid when a campaign starts, and every other week when it begins. A week's adverts count once it is over.
    for (const c of [...mine.campaigns]) if (ends(c, out.day)) {
      advertise(world, mine, c); moved = true; const over = weeksGone(c, out.day) >= c.weeks, short = !over && !out.canPay(c.weekly);
      if (over || short) { endCampaign(world, mine, c, out.day, over ? 'over' : 'cash'); out.tell(over ? 'over' : 'stopped', { place: c.at ?? null, country: c.country ?? null, region: c.region ?? null, weeks: weeksGone(c, out.day) }); }
    }
    if (weekday(day) === WEEK[0] && (save.timetables.length || Object.keys(mine.known).length > 1)) endWeek(world, save, day, at);
    if (moved) out.resell();
  },
  bills: (world, save, at, day) => (save.marketing?.campaigns ?? []).filter((c) => ends(c, day) && weeksGone(c, day) < c.weeks).map((c) => ({ bill: 'marketing', amount: c.weekly })),
  tells: {
    over: (world, save, note) => ({ title: 'Campaign Finished', text: `Your adverts for ${nameOf(world, { at: note.place, country: note.country, region: note.region })} have ended.`, page: 'marketing' }),
    stopped: (world, save, note) => ({ title: 'Campaign Stopped', text: `There wasn't enough cash for another week of adverts for ${nameOf(world, { at: note.place, country: note.country, region: note.region })}.`, page: 'marketing' }),
  },
};
