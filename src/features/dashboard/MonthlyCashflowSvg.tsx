import React, { useState } from 'react';
import { MonthlyBucket } from '../../lib/calculations/financeMath';
import { formatEurMinor } from '../../lib/formatting/germanFormat';

export const MonthlyCashflowSvg: React.FC<{ data: MonthlyBucket[] }> = ({ data }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="h-[220px] flex items-center justify-center text-body text-light-muted-ink dark:text-dark-muted-ink">
        No monthly transactions in selected period.
      </div>
    );
  }

  const width = 640;
  const height = 220;
  const padLeft = 64;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 32;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxMinor = Math.max(
    100000,
    ...data.map((d) => Math.max(d.incomeMinor, d.expenseMinor))
  );
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((r) => Math.round(maxMinor * r));
  const groupW = plotW / data.length;
  const barW = Math.min(18, Math.max(6, groupW * 0.28));
  const gap = 4;

  const active = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 min-h-6">
        <div className="flex items-center gap-4 text-helper text-light-muted-ink dark:text-dark-muted-ink">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-light-primary dark:bg-dark-primary inline-block" />
            <span>Income</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-light-accent dark:bg-dark-accent inline-block" />
            <span>Expenses</span>
          </span>
        </div>

        <div className="font-mono text-mono-sm tabular-nums text-light-ink dark:text-dark-ink">
          {active ? (
            <span>
              {active.label}: Income {formatEurMinor(active.incomeMinor)} · Expenses{' '}
              {formatEurMinor(active.expenseMinor)} · Net{' '}
              <span
                className={
                  active.incomeMinor - active.expenseMinor >= 0
                    ? 'text-light-positive dark:text-dark-positive'
                    : 'text-light-negative dark:text-dark-negative'
                }
              >
                {formatEurMinor(active.incomeMinor - active.expenseMinor, { signed: true })}
              </span>
            </span>
          ) : (
            <span className="text-light-muted-ink dark:text-dark-muted-ink">
              Hover a month bar to inspect EUR totals
            </span>
          )}
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto min-w-[440px] select-none"
          role="img"
          aria-label="Monthly income and expenses bar chart"
        >
          {ticks.map((t) => {
            const y = padTop + plotH - (t / maxMinor) * plotH;
            return (
              <g key={t}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  className="stroke-light-border dark:stroke-dark-border"
                  strokeWidth="1"
                  strokeDasharray={t === 0 ? undefined : '3 3'}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-light-muted-ink dark:fill-dark-muted-ink font-mono text-[10px] tabular-nums"
                >
                  {`${Math.round(t / 100)} €`}
                </text>
              </g>
            );
          })}

          {data.map((bucket, idx) => {
            const cx = padLeft + groupW * idx + groupW / 2;
            const inH = (bucket.incomeMinor / maxMinor) * plotH;
            const exH = (bucket.expenseMinor / maxMinor) * plotH;
            const isHover = hoveredIdx === idx;
            return (
              <g
                key={bucket.monthKey}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                {isHover && (
                  <rect
                    x={padLeft + groupW * idx + 2}
                    y={padTop}
                    width={Math.max(4, groupW - 4)}
                    height={plotH}
                    rx="4"
                    className="fill-light-surface-subtle dark:fill-dark-surface-subtle"
                  />
                )}
                <rect
                  x={cx - barW - gap / 2}
                  y={padTop + plotH - inH}
                  width={barW}
                  height={Math.max(2, inH)}
                  rx="2"
                  className="fill-light-primary dark:fill-dark-primary"
                  opacity={hoveredIdx === null || isHover ? 1 : 0.55}
                />
                <rect
                  x={cx + gap / 2}
                  y={padTop + plotH - exH}
                  width={barW}
                  height={Math.max(2, exH)}
                  rx="2"
                  className="fill-light-accent dark:fill-dark-accent"
                  opacity={hoveredIdx === null || isHover ? 1 : 0.55}
                />
                <text
                  x={cx}
                  y={height - 10}
                  textAnchor="middle"
                  className="fill-light-muted-ink dark:fill-dark-muted-ink font-label text-[10px]"
                >
                  {bucket.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
