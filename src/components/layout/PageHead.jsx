import './PageHead.css';

/**
 * Page header block shared by the list pages (live, saved…), in the same
 * style as the team, table and players page headers.
 */
export default function PageHead({ title, sub, live = false, children }) {
  return (
    <header className={`page-head ${live ? 'is-live' : ''}`}>
      <div className="page-head-id">
        <h1 className="page-head-title">
          {live && <span className="page-head-dot" aria-hidden="true" />}
          {title}
        </h1>
        {sub && <p className="page-head-sub">{sub}</p>}
      </div>
      {children && <div className="page-head-actions">{children}</div>}
    </header>
  );
}
