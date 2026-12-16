import { Link } from 'react-router-dom';
import { useDocumentHead } from '../hooks/useDocumentHead.js';
import { paths } from '../routes.js';
import PageHead from '../components/layout/PageHead.jsx';
import './PrivacyPage.css';

// Where people can reach you about privacy (an email address or a contact page URL).
// Until it is set, the "Contact" section is left out. Set it before relying on this page.
export const PRIVACY_CONTACT = 'manavkhandelwal72@gmail.com';

const LAST_UPDATED = '16 December 2026';

export default function PrivacyPage() {
  useDocumentHead({ kind: 'static', page: 'privacy' });
  const contactHref = PRIVACY_CONTACT.includes('@') ? `mailto:${PRIVACY_CONTACT}` : PRIVACY_CONTACT;

  return (
    <article className="privacy-page">
      <PageHead
        title="Privacy"
        sub="Matchday Arena has no accounts, no sign-in and no advertising, and it sets no cookies. This page lists everything the site stores and every service your browser talks to while you use it."
      >
        <p className="privacy-updated">Last updated {LAST_UPDATED}</p>
      </PageHead>

      <section>
        <h2>Stored only on your device</h2>
        <p>These stay in your browser’s storage. We never receive them, and clearing your browser’s site data removes them.</p>
        <ul>
          <li>Matches you star, teams and players you follow, players you opened recently, and your alert settings.</li>
          <li>Your guesses and streak in the daily game. We only count how many games are started in total each day.</li>
          <li>Your “Beat the model” picks and how they did. We only count how many picks are made in total each day.</li>
          <li>Whether phone notifications are on for this device.</li>
          <li>Tactics boards you save, which competition groups you collapsed, and which analytics section you last opened.</li>
          <li>Which alerts were already shown in this tab, so you don’t get the same one twice.</li>
          <li>A copy of the app’s files, fonts and team crests, so the site opens faster and works offline.</li>
          <li>How many times you’ve visited and whether you said “Not now” to installing the app, so we only suggest it at sensible moments.</li>
          <li>The last day this device was counted as a visitor (see “Counting visits” below). It is a date, not an ID.</li>
        </ul>
      </section>

      <section>
        <h2>Phone notifications (only if you turn them on)</h2>
        <p>When you turn on phone notifications, your browser gives us a push address for this device. We store, on our server:</p>
        <ul>
          <li>that push address and its encryption keys, which only let us send notifications to this device;</li>
          <li>the ID numbers of the teams you follow and the matches you starred;</li>
          <li>which alert types you want, and when the subscription was last updated.</li>
        </ul>
        <p>
          No name, email or location is involved. Notifications are delivered through your browser maker’s push service
          (for example Google, Apple or Mozilla). The data is deleted when you turn notifications off, or automatically
          once the push service tells us the address no longer works (for example after you uninstall the app).
          It is kept with our database provider, Upstash.
        </p>
      </section>

      <section>
        <h2>Feedback (only if you send it)</h2>
        <p>
          When you use the <Link to={paths.feedback()}>feedback page</Link>, we store your message, your email address if
          you gave one, the file you attached, the page you came from, and your browser’s name and version. Only the
          site’s owner can read them, and they are used only to fix problems and to reply to you.
        </p>
        <p>
          Messages are kept with Upstash and deleted after a year; attachments are kept in private storage at Vercel and
          deleted after about 90 days. To limit spam, the server keeps a scrambled (hashed) form of your IP address for
          one day. To have a message deleted sooner, write to the address at the end of this page.
        </p>
      </section>

      <section>
        <h2>Counting visits</h2>
        <p>
          We count page views with Vercel Web Analytics, which uses no cookies and does not identify you across sites.
          Before a page view is sent, the app removes everything after the page address (such as the date you picked or a
          shared tactics board), and only the type of page is grouped, for example “a match page”.
        </p>
        <p>
          We also count how many devices use the site. Once a day, the first time you open it, your browser tells our
          server “a device visited today”, and on your very first visit, “this device is new”. The server only adds 1 to
          those totals, kept with Upstash. No ID is created for your device, and no IP address or page is stored with the
          count. To stop one network from inflating the numbers, the server keeps a scrambled (hashed) form of your IP
          address for that day only, and deletes it after 24 hours.
        </p>
        <p>
          With that daily count, your browser says roughly where the visit came from, as one word such as “Google”,
          “WhatsApp” or “a shared link”, never the address of the page. Links made with our Share buttons end in
          “?via=share” for this; the app removes it as soon as the page opens.
        </p>
        <p>
          We also add up how the site is used: how many times each match and team page is opened (by its number and
          name), and how many shares, follows, match-tab clicks and app installs there are. These are sent in small
          batches and stored only as daily totals, with nothing that identifies you or your device.
        </p>
      </section>

      <section>
        <h2>Services your browser contacts</h2>
        <p>
          Like any website, these services receive your IP address and browser details when your browser asks them for something.
          Each handles that under its own privacy policy.
        </p>
        <ul>
          <li><strong>Vercel</strong> hosts the site and our server functions, and stores files attached to feedback.</li>
          <li><strong>Render</strong> hosts our analytics service, which serves expected goals and predictions.</li>
          <li><strong>ESPN</strong> provides scores, fixtures, tables, line-ups and team crests. Our own server fetches scores and tables from ESPN and passes them on; images such as crests load from ESPN directly.</li>
          <li><strong>Wikipedia and Wikimedia Commons</strong> provide player photos, and the appearances and goals on player pages. Your browser asks Wikipedia for these directly.</li>
          <li><strong>Google Fonts</strong> provides the site’s fonts.</li>
          <li><strong>YouTube</strong>, only if you follow a “highlights” link.</li>
        </ul>
      </section>

      <section>
        <h2>What we don’t do</h2>
        <p>We don’t sell or share data for advertising, build profiles, or use the information above for anything except running the features described here.</p>
      </section>

      {PRIVACY_CONTACT && (
        <section>
          <h2>Contact</h2>
          <p>Questions, or want your notification data removed? Contact <a href={contactHref}>{PRIVACY_CONTACT}</a>.</p>
        </section>
      )}

      <p className="privacy-back"><Link to={paths.about()}>About Matchday Arena and its data sources</Link></p>
    </article>
  );
}
