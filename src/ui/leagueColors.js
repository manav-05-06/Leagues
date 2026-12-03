// Scarf-stripe colour per competition (Terrace design). Plain data so Node tests can import it.
export const LEAGUE_SCARF = {
  'eng.1': '#6a2c91',
  'esp.1': '#ee8707',
  'ita.1': '#0a8fd8',
  'ger.1': '#d20515',
  'fra.1': '#c8d400',
  'uefa.champions': '#2346c4',
  'uefa.europa': '#f26522',
  'uefa.europa.conf': '#1aa64a',
  'ned.1': '#e8431b',
  'por.1': '#1d3fbb',
  'usa.1': '#2f6fd6',
  'ksa.1': '#14a44d',
  'eng.fa': '#c8102e',
  'esp.copa_del_rey': '#c8102e',
  'conmebol.libertadores': '#e8b10c',
  'uefa.nations': '#1d6fd1',
  'fifa.world': '#8a1538',
  'uefa.euro': '#1d4ed8',
  'fifa.friendly': '#6e6e73',
};

export const NEUTRAL_SCARF = '#6e6e73';

export function scarfColor(slug) {
  return LEAGUE_SCARF[slug] || NEUTRAL_SCARF;
}
