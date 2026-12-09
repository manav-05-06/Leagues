// Credit for the StatsBomb open data the xG model is trained on.
// StatsBomb's terms also ask for their logo; we decided (Dec 2026) to keep a
// text credit only, accepting that small gap for this free project.
export default function StatsBombCredit() {
  return (
    <footer className="analytics-footer-credits">
      <span>Expected goals model trained on</span>
      <a href="https://github.com/statsbomb/open-data" target="_blank" rel="noopener noreferrer">
        StatsBomb open data
      </a>
    </footer>
  );
}
