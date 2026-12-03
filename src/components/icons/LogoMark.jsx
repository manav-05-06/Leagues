// The site's mark: a pitch seen from above (halfway line + centre circle) on a signage-yellow badge.
export default function LogoMark({ size = 24, title }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : 'true'}
      className="logo-mark"
    >
      {title && <title>{title}</title>}
      <rect x="1" y="1" width="30" height="30" rx="2" fill="var(--accent, #f5d90a)" />
      <line x1="16" y1="1" x2="16" y2="31" stroke="var(--bg, #0b0b0c)" strokeWidth="2.5" />
      <circle cx="16" cy="16" r="6" fill="none" stroke="var(--bg, #0b0b0c)" strokeWidth="2.5" />
    </svg>
  );
}
