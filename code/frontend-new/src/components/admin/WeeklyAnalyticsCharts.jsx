import { useMemo, useState, useEffect } from 'react';
import { chartColors } from '../../shared/styles/colors';
import { getAnalyticsConfig } from '../../services/api/dashboardService';

const DEFAULT_METRICS = [
  { key: 'rainfall', label: 'Rainfall', unit: 'mm', color: chartColors[0], maxValue: 10 },
  { key: 'moisture', label: 'Moisture', unit: '%', color: chartColors[1], maxValue: 100 },
];

const SVG_WIDTH = 640;
const SVG_HEIGHT = 300;
const MARGIN = { top: 18, right: 18, bottom: 58, left: 52 };
const GRID_STEPS = 10;

function normalizeMetricValue(metric, value) {
	const parsed = Number(value);
	if (!Number.isFinite(parsed)) {
		return 0;
	}
	return Math.max(0, Math.min(metric.maxValue, parsed));
}

function getTickValues(maxValue) {
	return Array.from({ length: GRID_STEPS + 1 }, (_, index) => maxValue - (maxValue / GRID_STEPS) * index);
}

function WeeklyMetricLineChart({ probe, metric, selectedDate }) {
	const hasHistoryData = Array.isArray(probe?.history) && probe.history.length > 0;

	const series = useMemo(() => {
		if (!selectedDate) return [];

		// Generate the last 7 days ending at selectedDate
		const days = [];
		for (let i = 6; i >= 0; i--) {
			const d = new Date(selectedDate);
			d.setDate(d.getDate() - i);
			
			const year = d.getFullYear();
			const month = String(d.getMonth() + 1).padStart(2, '0');
			const day = String(d.getDate()).padStart(2, '0');
			
			days.push({
				dateObj: d,
				dateStr: `${year}-${month}-${day}`,
				label: `${d.toLocaleString('default', { month: 'short' })} ${day}`
			});
		}

		return days.map(dayInfo => {
			const readingsForDay = probe?.history?.filter(p => {
				if (!p.timestamp && !p.label) return false;
				const timeString = p.timestamp || p.label;
				return timeString.startsWith(dayInfo.dateStr);
			}) || [];
			
			let val = null;
			if (readingsForDay.length > 0) {
				const sum = readingsForDay.reduce((acc, curr) => acc + (curr[metric.key] !== undefined ? Number(curr[metric.key]) : 0), 0);
				val = sum / readingsForDay.length;
			}
			
			return {
				label: dayInfo.label,
				value: val !== null ? Number(val.toFixed(2)) : null
			};
		});
	}, [probe?.history, metric, selectedDate]);

	const dynamicMax = useMemo(() => {
		const maxSeriesValue = Math.max(...series.map((s) => s.value ?? 0));
		if (metric.key === 'rainfall') {
			return Math.max(1, Math.ceil(maxSeriesValue * 1.2)); // Minimum 1 for rainfall scale
		} else if (metric.key === 'vibration') {
			return Math.max(10, Math.ceil(maxSeriesValue * 1.2));
		}
		return metric.maxValue; // E.g. moisture scales to 100
	}, [series, metric]);

	const plotWidth = SVG_WIDTH - MARGIN.left - MARGIN.right;
	const plotHeight = SVG_HEIGHT - MARGIN.top - MARGIN.bottom;
	const pointGap = series.length > 1 ? plotWidth / (series.length - 1) : 0;
	const chartMax = dynamicMax;
	const yTicks = getTickValues(chartMax);
	const chartScale = plotHeight / chartMax;

	const validPoints = series.map((entry, index) => {
		if (entry.value === null) return null;
		const x = MARGIN.left + index * pointGap;
		const y = MARGIN.top + plotHeight - (entry.value * chartScale);
		return `${x},${y}`;
	}).filter(Boolean);

	const polylinePoints = validPoints.join(' ');

	return (
		<article className="chart-card chart-card--line" style={{ width: '100%' }}>
			<div className="chart-card__header">
				<div>
					<span className="section-label">7-Day History</span>
					<h3>{metric.label}</h3>
				</div>
				<span className="chart-card__unit">{metric.unit}</span>
			</div>

			<svg
				className="bar-chart-svg"
				viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
				style={{ width: '100%', height: 'auto', display: 'block' }}
				role="img"
				aria-label={`${metric.label} weekly line chart`}
			>
				<rect x="0" y="0" width={SVG_WIDTH} height={SVG_HEIGHT} rx="14" fill="#f7f8f5" />
				{!hasHistoryData && (
					<text
						x={SVG_WIDTH / 2}
						y={SVG_HEIGHT / 2}
						textAnchor="middle"
						dominantBaseline="middle"
						fill="#5d7387"
						fontSize="14"
						fontWeight="600"
					>
						No historical data from API yet
					</text>
				)}

				<g className="bar-chart-grid">
					{yTicks.map((tick) => {
						const y = MARGIN.top + plotHeight - tick * chartScale;
						return (
							<g key={tick}>
								<line
									x1={MARGIN.left}
									y1={y}
									x2={SVG_WIDTH - MARGIN.right}
									y2={y}
									className={tick === 0 ? 'bar-chart-grid__line bar-chart-grid__line--base' : 'bar-chart-grid__line'}
									stroke={tick === 0 ? '#cbd5e1' : '#e2e8f0'}
									strokeWidth="1"
								/>
								<text x={MARGIN.left - 8} y={y + 4} textAnchor="end" fill="#94a3b8" fontSize="11">
									{Number.isInteger(tick) ? tick : tick.toFixed(1)}
								</text>
							</g>
						);
					})}
				</g>

				<line
					x1={MARGIN.left}
					y1={MARGIN.top}
					x2={MARGIN.left}
					y2={MARGIN.top + plotHeight}
					stroke="#cbd5e1"
					strokeWidth="1"
				/>
				<line
					x1={MARGIN.left}
					y1={MARGIN.top + plotHeight}
					x2={SVG_WIDTH - MARGIN.right}
					y2={MARGIN.top + plotHeight}
					stroke="#cbd5e1"
					strokeWidth="1"
				/>

				<g className="bar-chart-x-grid">
					{series.map((entry, index) => {
						const x = MARGIN.left + index * pointGap;
						return (
							<line
								key={`grid-x-${index}`}
								x1={x}
								y1={MARGIN.top}
								x2={x}
								y2={MARGIN.top + plotHeight}
								stroke="#f1f5f9"
								strokeWidth="1"
							/>
						);
					})}
				</g>

				{/* The Continuous Line */}
				{polylinePoints && (
					<polyline
						points={polylinePoints}
						fill="none"
						stroke={metric.color}
						strokeWidth="3"
						strokeLinecap="round"
						strokeLinejoin="round"
					/>
				)}

				{/* Data Points */}
				<g className="line-chart-points">
					{series.map((entry, index) => {
						if (entry.value === null) return null;
						const x = MARGIN.left + index * pointGap;
						const y = MARGIN.top + plotHeight - (entry.value * chartScale);
						return (
							<circle
								key={`point-${index}`}
								cx={x}
								cy={y}
								r="4"
								fill="#ffffff"
								stroke={metric.color}
								strokeWidth="2"
							/>
						);
					})}
				</g>

				{/* X-Axis Labels */}
				<g className="bar-chart-labels">
					{series.map((entry, index) => {
						const x = MARGIN.left + index * pointGap;
						return (
							<text
								key={`label-${index}`}
								x={x}
								y={SVG_HEIGHT - 20}
								textAnchor="middle"
								transform={`rotate(-45 ${x} ${SVG_HEIGHT - 20})`}
								fill="#64748b"
								fontSize="11"
							>
								{entry.label}
							</text>
						);
					})}
				</g>
			</svg>
		</article>
	);
}

export default function WeeklyAnalyticsCharts({ probe, selectedDate }) {
	if (!probe) return null;

	const [metrics, setMetrics] = useState(DEFAULT_METRICS);

	useEffect(() => {
		let active = true;
		(async () => {
			try {
				const cfg = await getAnalyticsConfig();
				if (!active) return;
				setMetrics(cfg.metrics ?? DEFAULT_METRICS);
			} catch (e) {
				// keep defaults
			}
		})();
		return () => { active = false; };
	}, []);

	return (
		<section className="panel-card panel-card--analytics">
			<div className="panel-card__title-row">
				<div>
					<span className="section-label">Weekly Analytics</span>
					<h2 className="panel-card__title">7-Day history for {probe.id} ending {selectedDate.toLocaleDateString()}</h2>
				</div>
			</div>

			<div className="charts-grid">
				{metrics.map((metric) => (
					<WeeklyMetricLineChart 
						key={metric.key} 
						metric={metric} 
						probe={probe} 
						selectedDate={selectedDate}
					/>
				))}
			</div>
		</section>
	);
}
