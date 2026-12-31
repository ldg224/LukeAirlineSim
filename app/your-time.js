// The player's own clock, for what happens to them: deliveries, messages, work that ends and deadlines. Flights, and days that begin at midnight at home, keep the airport's.
export const yourZone = () => { const { timeZone } = Intl.DateTimeFormat().resolvedOptions(); return timeZone || 'UTC'; };
// Said after a time when the clock at home shows something else, so nobody has to guess whose it is.
export const yourNote = (fmt, ms, zone) => (`${fmt.day(ms, zone)} ${fmt.time(ms, zone)}` === `${fmt.day(ms, yourZone())} ${fmt.time(ms, yourZone())}` ? '' : ' your time');
// "Fri, 1 Jan, 19:15", with whose time it is when that matters.
export const yourWhen = (fmt, ms, zone) => `${fmt.day(ms, yourZone())}, ${fmt.time(ms, yourZone())}${yourNote(fmt, ms, zone)}`;
