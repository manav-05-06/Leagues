import { Share2 } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { shareUrl } from '../ui/share.js';
import { trackFeature } from '../track.js';

/**
 * Share a page of this site. Phones (and browsers that have one) open the
 * system share sheet: WhatsApp, Messages, X and so on. Elsewhere the link is
 * copied. Either way the link shows a preview card with the page's own image.
 *
 * path: the page, e.g. paths.match(m). text: a line to go with it (src/ui/share.js).
 * iconOnly: a small round button (in card headers); label stays for screen readers.
 * copyText: where there's no share sheet, copy the words with the link (a result, not just a page).
 * what: which button it is, for the site's stats ('match', 'prediction', 'player', 'team').
 *   Counted on the tap: browsers don't reliably say whether a share went through
 *   (iPhone often reports sharing to WhatsApp as cancelled), and links that do
 *   get opened are counted on arrival (?via=share).
 */
export default function ShareButton({ path, title, text, what, label = 'Share', className = '', iconOnly = false, copyText = false }) {
  const onClick = async () => {
    if (what) trackFeature(`share:${what}`);
    const url = shareUrl(path, window.location.origin);
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return; // closed the share sheet
        // Not allowed here (e.g. inside some in-app browsers): copy instead.
      }
    }
    try {
      await navigator.clipboard.writeText(copyText ? `${text}\n${url}` : url);
      toast.success(copyText ? 'Copied. Paste it in a chat or post.' : 'Link copied. Paste it in a chat or post: it shows a preview.', { id: 'share-copied' });
    } catch {
      toast(`Copy this link: ${url}`, { id: 'share-copied', duration: 8000 });
    }
  };

  return (
    <button
      type="button"
      className={`share-btn ${iconOnly ? 'share-btn-icon' : ''} ${className}`.trim()}
      onClick={onClick}
      aria-label={iconOnly ? label : undefined}
      title={iconOnly ? label : undefined}
    >
      <Share2 size={16} aria-hidden="true" />
      {!iconOnly && label}
    </button>
  );
}
