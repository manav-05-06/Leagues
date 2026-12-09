import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import LineChart, { ChartTip } from './LineChart.jsx';

const data = [
  { minute: 0, home: 40, away: 30 },
  { minute: 45, home: 60, away: 20 },
  { minute: 90, home: 90, away: 5 },
];
const series = [
  { key: 'home', color: '#f00', curve: 'monotone' },
  { key: 'away', color: '#00f', curve: 'step' },
];

beforeEach(() => {
  // happy-dom has no layout: give the chart a width to draw into.
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400);
  vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 400, height: 160 });
});

describe('LineChart', () => {
  it('draws one line per series, axes and markers', () => {
    const { container } = render(
      <LineChart data={data} series={series} yDomain={[0, 100]} yTickFormat={(v) => `${v}%`} markers={[{ x: 45, y: 60, fill: '#fff', stroke: '#f00' }]} />,
    );
    const paths = container.querySelectorAll('path');
    expect(paths).toHaveLength(2);
    paths.forEach((p) => expect(p.getAttribute('d')).not.toMatch(/NaN/));
    expect(paths[1].getAttribute('d')).toMatch(/H.*V/); // step line
    expect(container.querySelectorAll('circle')).toHaveLength(1);
    expect(screen.getByText("45'")).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();
  });

  it('shows the tooltip for the nearest minute and hides it on leave', () => {
    const { container } = render(
      <LineChart
        data={data}
        series={series}
        renderTooltip={(d) => <ChartTip title={<span>Minute {d.minute}</span>}>home {d.home}</ChartTip>}
      />,
    );
    const svg = container.querySelector('svg');

    fireEvent.pointerMove(svg, { clientX: 390 });
    expect(screen.getByText('Minute 90')).toBeInTheDocument();

    fireEvent.pointerMove(svg, { clientX: 200 });
    expect(screen.getByText('Minute 45')).toBeInTheDocument();

    fireEvent.pointerLeave(svg);
    expect(screen.queryByText(/Minute/)).not.toBeInTheDocument();
  });

  it('draws nothing with fewer than two points', () => {
    const { container } = render(<LineChart data={[data[0]]} series={series} />);
    expect(container.querySelector('svg')).toBeNull();
  });
});
