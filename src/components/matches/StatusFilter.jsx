export default function StatusFilter({
  statusFilter = 'all',
  onStatusChange,
  counts = { all: 0, live: 0, finished: 0, upcoming: 0 },
}) {
  const items = [
    { id: 'all', label: 'All', count: counts.all ?? 0 },
    { id: 'live', label: 'Live', count: counts.live ?? 0, isLive: true },
    { id: 'finished', label: 'Finished', count: counts.finished ?? 0 },
    { id: 'upcoming', label: 'Upcoming', count: counts.upcoming ?? 0 },
  ];

  return (
    <div className="status-filter-container" role="region" aria-label="Status filter">
      <div className="status-filter" role="tablist">
        {items.map((item) => {
          const isActive = statusFilter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`status-filter-btn ${isActive ? 'active' : ''} ${item.isLive && item.count > 0 ? 'has-live' : ''}`}
              onClick={() => onStatusChange(item.id)}
            >
              {item.isLive && item.count > 0 && <span className="live-pulse-dot" aria-hidden="true" />}
              <span className="status-filter-label">{item.label}</span>
              <span className="status-filter-count tabular-nums">{item.count}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
