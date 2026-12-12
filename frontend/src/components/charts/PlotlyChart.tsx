import { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
// @ts-expect-error plotly.js-dist-min provides prebuilt browser bundle without bundled d.ts
import Plotly from 'plotly.js-dist-min';
import { useUIStore } from '@/stores/uiStore';

export interface PlotlyChartHandle {
  exportPng: (filename?: string) => void;
  resetCamera: () => void;
}

interface PlotlyChartProps {
  data: Array<Record<string, unknown>>;
  layout?: Record<string, unknown>;
  className?: string;
  height?: number;
}

export const PlotlyChart = forwardRef<PlotlyChartHandle, PlotlyChartProps>(
  ({ data, layout = {}, className = '', height = 420 }, ref) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const theme = useUIStore((s) => s.theme);

    useImperativeHandle(ref, () => ({
      exportPng: (filename = 'nexus-chart') => {
        if (!containerRef.current) return;
        Plotly.downloadImage(containerRef.current, {
          format: 'png',
          width: 1200,
          height: 800,
          filename,
        });
      },
      resetCamera: () => {
        if (!containerRef.current) return;
        Plotly.relayout(containerRef.current, {
          'scene.camera': { eye: { x: 1.4, y: 1.4, z: 1.2 } },
        });
      },
    }));

    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const isDark = theme === 'dark';
      const mergedLayout: Record<string, unknown> = {
        autosize: true,
        height,
        paper_bgcolor: 'rgba(0,0,0,0)',
        plot_bgcolor: isDark ? 'rgba(11,17,32,0.45)' : 'rgba(248,250,252,0.75)',
        font: { color: isDark ? '#F8FAFC' : '#0F172A', family: 'Inter, sans-serif', size: 12 },
        margin: { l: 50, r: 24, t: 44, b: 48 },
        xaxis: { gridcolor: isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)' },
        yaxis: { gridcolor: isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)' },
        ...layout,
      };

      Plotly.react(el, data, mergedLayout, {
        responsive: true,
        displaylogo: false,
        modeBarButtonsToRemove: ['lasso2d', 'select2d'],
      });

      return () => {
        Plotly.purge(el);
      };
    }, [data, layout, theme, height]);

    return <div ref={containerRef} className={`w-full ${className}`} />;
  }
);
PlotlyChart.displayName = 'PlotlyChart';
