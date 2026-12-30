// The privacy page, in plain words. It opens over whatever the player was doing, before or after signing in.
export function showPrivacy(world) {
  const box = document.createElement('dialog'), part = (title, words) => `<h3>${title}</h3><p>${words}</p>`;
  box.className = 'away on-privacy'; box.setAttribute('aria-labelledby', 'privacy-title');
  box.innerHTML = `<header><h2 id="privacy-title" tabindex="-1" autofocus>Privacy</h2></header><div class="on-words">
    ${part('What Is Kept', 'Your email address, your password in a scrambled form nobody can read back, when you last signed in, and your airlines, with a public card for each one that other players’ games read. That’s all. There are no ads and no tracking.')}
    ${part('Where It Is Kept', 'In Firebase, a Google service, and nowhere else. The browser you play in only remembers who is signed in and how you like the screen. When you sign in, Google also notes your internet address and browser type for a few weeks to stop break-ins. The game’s files come from GitHub, which sees your internet address too.')}
    ${part('Who Can See It', 'Other players see what an airline shows the world: its name, codes, logo and description, home, aircraft, routes, flight times and fares, how full its flights are, how passengers rate it, its season results, and which used aircraft it took and when. They never see your cash, your bills or your email, and can’t open or change your airlines. The game’s owner runs the service, so they can see your email and could open your saved airlines to fix a problem.')}
    ${world.agreements.on ? part('Contracts With Other Players', 'Only you and the other player can see an offer or a contract between you. If you delete your account, offers you sent are removed, offers you got are turned down, and signed contracts get notice. Everyone can see which flights are flown under a contract, and how many were flown each week. The same goes for aircraft you sell or lease to each other: only you two see the offer, and everyone can see whose fleet the aircraft is in. The other player keeps what they had with you, under your airline’s number, until its place is used again.') : ''}
    ${world.agreements.on ? part('Alliances', 'Every player can see which alliance your airline is in or has asked to join, and who has been invited. If you delete your account, your airline leaves first and that is removed. An alliance you led goes to another member, with its name, words, logo and banner, or closes when nobody else is in it.') : ''}
    ${part('Emails', 'You only get one when you ask for a new password, or when your email address changes. Firebase sends them.')}
    ${part('Deleting It', 'Delete Account in Settings removes your account, your airlines and what they took from the Used Market from Firebase straight away. Google may take up to 180 days to clear its backups.')}
    </div><form method="dialog"><button class="button">Close</button></form>`;
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); }); box.addEventListener('close', () => box.remove());
  document.body.append(box); box.showModal();
}
