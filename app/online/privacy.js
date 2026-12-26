// The privacy page, in plain words. It opens over whatever the player was doing, before or after signing in.
export function showPrivacy() {
  const box = document.createElement('dialog'), part = (title, words) => `<h3>${title}</h3><p>${words}</p>`;
  box.className = 'away on-privacy'; box.setAttribute('aria-labelledby', 'privacy-title');
  box.innerHTML = `<header><h2 id="privacy-title" tabindex="-1" autofocus>Privacy</h2></header><div class="on-words">
    ${part('What Is Kept', 'Your email address, your password in a scrambled form nobody can read back, when you last signed in, and your airline. That’s all. There are no ads and no tracking.')}
    ${part('Where It Is Kept', 'In Firebase, a Google service, and in the browser you play in. When you sign in, Google also notes your internet address and browser type for a few weeks to stop break-ins. The game’s files come from GitHub, which sees your internet address too.')}
    ${part('Who Can See It', 'Other players can’t open your airline or see your email. The game’s owner runs the service, so they can see your email and could open your saved airline to fix a problem.')}
    ${part('Emails', 'You only get one when you ask for a new password, or when your email address changes. They are sent through a Gmail account.')}
    ${part('Deleting It', 'Delete Account in Settings removes your account and your airline from Firebase and from that browser straight away. Google may take up to 180 days to clear its backups. Another device you played on keeps its copy until you clear that browser.')}
    </div><form method="dialog"><button class="button">Close</button></form>`;
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); }); box.addEventListener('close', () => box.remove());
  document.body.append(box); box.showModal();
}
