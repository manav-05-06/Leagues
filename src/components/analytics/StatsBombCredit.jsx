// StatsBomb's open data terms: anyone publishing work based on the data must
// name StatsBomb as the source and show the StatsBomb logo from their Media Pack.
//
// To show the logo: download it from StatsBomb's Media Pack and save it as
// src/assets/credits/statsbomb-logo.svg (or .png). It appears here
// automatically; until then only the text credit shows.
const logos = import.meta.glob('../../assets/credits/statsbomb-logo.{svg,png}', { eager: true, query: '?url', import: 'default' });
const LOGO = Object.values(logos)[0] || '';

export default function StatsBombCredit() {
  return (
    <footer className="analytics-footer-credits">
      <span>Expected goals model trained on</span>
      <a href="https://github.com/statsbomb/open-data" target="_blank" rel="noopener noreferrer">
        {LOGO && <img src={LOGO} alt="" height={16} className="analytics-credit-logo" />}
        StatsBomb open data
      </a>
    </footer>
  );
}
