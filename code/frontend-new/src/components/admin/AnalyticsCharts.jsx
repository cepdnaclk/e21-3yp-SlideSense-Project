import { useMemo, useState, useEffect } from 'react';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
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

function MetricLineChart({ probe, metric, selectedDate }) {
	const hasHistoryData = Array.isArray(probe?.history) && probe.history.length > 0;

	const series = useMemo(() => {
		if (!selectedDate) return [];

		// Format to YYYY-MM-DD
		const year = selectedDate.getFullYear();
		const month = String(selectedDate.getMonth() + 1).padStart(2, '0');
		const day = String(selectedDate.getDate()).padStart(2, '0');
		const dateStr = `${year}-${month}-${day}`;

		const historyForDate = probe?.history?.filter(p => {
			if (!p.timestamp && !p.label) return false;
			const timeString = p.timestamp || p.label;
			return timeString.startsWith(dateStr);
		}) || [];

		return Array.from({ length: 24 }, (_, hour) => {
			const paddedHour = String(hour).padStart(2, '0');
			const prefix = `${dateStr} ${paddedHour}:`;
			// Grab all readings for this hour and average them, or just take the first one
			const readings = historyForDate.filter(p => (p.timestamp || p.label).startsWith(prefix));
			
			let val = null;
			if (readings.length > 0) {
				const sum = readings.reduce((acc, curr) => acc + normalizeMetricValue(metric, curr[metric.key]), 0);
				val = sum / readings.length;
			}
			
			return {
				label: `${paddedHour}:00`,
				value: val !== null ? Number(val.toFixed(2)) : null
			};
		});
	}, [probe?.history, metric, selectedDate]);

	const plotWidth = SVG_WIDTH - MARGIN.left - MARGIN.right;
	const plotHeight = SVG_HEIGHT - MARGIN.top - MARGIN.bottom;
	const pointGap = series.length > 1 ? plotWidth / (series.length - 1) : 0;
	const chartMax = useMemo(() => {
		const maxDataVal = Math.max(...series.map(entry => entry.value || 0));
		if (maxDataVal === 0) return metric.maxValue || 10;
		// Add 20% headroom and round up to a nice number
		let dynamicMax = Math.ceil(maxDataVal * 1.2);
		if (metric.key === 'moisture') {
			return Math.min(100, Math.max(10, dynamicMax));
		}
		return dynamicMax;
	}, [series, metric]);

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
					<span className="section-label">Hourly History</span>
					<h3>{metric.label}</h3>
				</div>
				<span className="chart-card__unit">{metric.unit}</span>
			</div>

			<svg
				className="bar-chart-svg"
				viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
				style={{ width: '100%', height: 'auto', display: 'block' }}
				role="img"
				aria-label={`${metric.label} line chart`}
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
									{tick % 1 !== 0 ? tick.toFixed(1) : tick}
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

				{/* X-Axis Labels (every 2 hours to avoid overlap) */}
				<g className="bar-chart-labels">
					{series.map((entry, index) => {
						if (index % 2 !== 0) return null;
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

export default function AnalyticsCharts({ probe, selectedDate: controlledDate, onDateChange }) {
	if (!probe) {
		return (
			<section className="panel-card panel-card--analytics panel-card--empty">
				<div className="panel-card__title-row">
					<div>
						<span className="section-label">Analytics</span>
						<h2 className="panel-card__title">No probe selected</h2>
					</div>
				</div>
				<p className="empty-state">Select a probe to review hourly history.</p>
			</section>
		);
	}

	const [metrics, setMetrics] = useState(DEFAULT_METRICS);
	const [internalDate, setInternalDate] = useState(new Date());
	
	const selectedDate = controlledDate !== undefined ? controlledDate : internalDate;
	const setSelectedDate = onDateChange || setInternalDate;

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
			<div className="panel-card__title-row" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem', alignItems: 'center' }}>
				<div>
					<span className="section-label">Daily Hourly Analytics</span>
					<h2 className="panel-card__title">24-hour history for {probe.id}</h2>
				</div>
				
				<div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: '#f8f9fa', padding: '0.5rem 1rem', borderRadius: '8px' }}>
					<span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-light)' }}>Date:</span>
					<DatePicker
						selected={selectedDate}
						onChange={(date) => setSelectedDate(date)}
						dateFormat="MMM d, yyyy"
						className="date-picker-single"
						maxDate={new Date()}
					/>
				</div>
			</div>

			<div className="charts-grid">
				{metrics.map((metric) => (
					<MetricLineChart 
						key={metric.key} 
						metric={metric} 
						probe={probe} 
						selectedDate={selectedDate}
					/>
				))}
			</div>
			
			<style>{`
				.date-picker-single {
					padding: 0.5rem 0.75rem;
					border-radius: 6px;
					border: 1px solid var(--border);
					font-size: 0.95rem;
					width: 140px;
					cursor: pointer;
				}
				.date-picker-single:focus {
					outline: none;
					border-color: var(--primary);
					box-shadow: 0 0 0 2px rgba(0, 46, 107, 0.1);
				}
				.react-datepicker-wrapper {
					margin: 0;
				}
			`}</style>
		</section>
	);
}