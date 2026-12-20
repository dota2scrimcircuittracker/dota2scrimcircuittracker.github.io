// Privacy: what the site stores, where, and how to get something taken down. Plain list, kept
// to what the code really does (lib/store.js for the database, lib/visits.js for counts).
import { app, pageHead, setTitle } from "../core.js";

export function renderPrivacy() {
  setTitle("Privacy");
  app.innerHTML = `${pageHead("AD2L Stat Tracker", "Privacy")}
  <div class="privacy">
    <p>A free fan site run by Fav. No ads; the only thing sold is tokens in the Gallery shop. This page lists what the site keeps and where.</p>

    <h2>League stats</h2>
    <p>Standings, games, player names, Steam account IDs and recent public matches come from
      <a href="https://dota.playon.gg/" target="_blank" rel="noopener">PlayOn</a> and
      <a href="https://www.opendota.com/" target="_blank" rel="noopener">OpenDota</a>, both already public. A sync copies them here regularly.</p>

    <h2>What you type in</h2>
    <p>These are saved to a Google Firebase database and shown to everyone on the site:</p>
    <ul>
      <li><b>Predictions and brackets</b>: the name you type and your picks.</li>
      <li><b>Uploaded games</b>: the teams, heroes, players and stats read from your screenshots. The screenshots themselves stay in your browser.</li>
      <li><b>Casts</b>: the link and the caster's name.</li>
      <li><b>Scheduled scrims</b>: the two teams, the start time and the format.</li>
      <li><b>Teams you make for scrims</b>: the name, division and players you picked, plus the hours and events they add. Only the players on the team can read them. A scrim it asks for or answers shows the team's name and division to everyone.</li>
      <li><b>Free agent listings</b>: your Steam account ID and what you put in the listing, including your Discord name. Anyone can read them until you remove yours. They leave the board 30 days after your last update.</li>
    </ul>
    <p><b>Feedback</b> isn't shown on the site: your name, your notes and pictures of the pages you marked go to Fav, and may be posted in the league Discord to follow up.</p>

    <h2>Public posts and activity</h2>
    <p>Posts, comments, images you attach to them, reactions, polls and shared highlights are public. They are stored by the site's Cloudflare service with your Steam account ID. Card designs and selected pack pulls can also appear on the public Feed. The defaults include new designs, epic and legendary pulls and Arcana pulls, including copies.</p>
    <p>Change automatic posting on your profile's Posts tab or under Me → Social settings. This affects future posts. Delete an existing post from its options menu. Turning off automatic posting does not hide your public cards or league stats.</p>
    <p>Your account stores follows, blocks, sharing preferences and notifications. Blocking hides that player's posts, comments and card stories from you and stops their activity notifications. Other visitors can still see public content. Report a post or reply from its options menu to send its link and your note to Fav.</p>
    <p>Post drafts and attachments stay in this browser under your account until you discard or publish them. Signing out leaves local drafts for your next visit. Clear site data if you share this device. Steam sign-in can also save your public Steam name and recent public match history for a player profile.</p>
    <p>When you enable notifications, the service stores a subscription for this device. Your phone may display a preview of a reply, comment or mention on its lock screen. Disable notifications in Me or your device settings.</p>

    <h2>Your browser</h2>
    <p>Firebase gives each browser a random ID, with no name or email, so you can edit or delete what you added. Settings (theme, colour-blind mode, my team, hero grids, the name you last typed) are kept in your browser's own storage. There are no advertising or tracking cookies.</p>

    <h2>Shop payments</h2>
    <p>Tokens are paid for through <a href="https://stripe.com/privacy" target="_blank" rel="noopener">Stripe</a>. Your card details go to Stripe and never reach this site. The site keeps your Steam account ID, your token balance, the Stripe payment ID and what you spent tokens on, so it can credit you and handle a refund. Stripe keeps its own payment records as the law requires.</p>

    <h2>Visit counts</h2>
    <p>Page views are counted with <a href="https://www.goatcounter.com/" target="_blank" rel="noopener">GoatCounter</a>: which page was opened, with no cookies and nothing that identifies you. If you add the site to your home screen as an app, installs, app opens and taps on Download app are counted the same way.</p>

    <h2>Getting something removed</h2>
    <p>Want your name, a prediction, an upload, a cast or a feedback ticket taken down? Ask Fav on the
      <a href="https://discord.gg/rPWa2tvt9k" target="_blank" rel="noopener">Discord</a>. Stats that come from PlayOn or OpenDota are theirs to change; once they do, the next sync picks it up.</p>
  </div>`;
}
