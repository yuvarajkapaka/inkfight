/**
 * The drawing surface. Converts pointer events (mouse, touch, stylus, with
 * coalesced events for smooth fast strokes) into samples for the DOM-free
 * StrokeRecorder, and repaints the canvas whenever `revision` changes.
 */
import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { PointerSample, StrokeRecorder } from '../../drawing/capture';
import type { Classification } from '../../drawing/classifier';
import { DRAW_CANVAS_SIZE } from '../../drawing/types';
import { renderPad, type OverlayOptions } from './renderPad';

export type PadChange = 'live' | 'commit';

interface DrawingPadProps {
  readonly recorder: StrokeRecorder;
  /** Bump to repaint (strokes changed, analysis arrived, overlays toggled…). */
  readonly revision: number;
  readonly analysis: Classification | null;
  readonly overlays: OverlayOptions;
  readonly onChange: (kind: PadChange) => void;
}

export function DrawingPad({ recorder, revision, analysis, overlays, onChange }: DrawingPadProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Repaint at device resolution.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const px = Math.round(DRAW_CANVAS_SIZE * dpr);
    if (canvas.width !== px) {
      canvas.width = px;
      canvas.height = px;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderPad(ctx, { strokes: recorder.strokes, current: recorder.current, analysis, overlays });
  }, [recorder, revision, analysis, overlays]);

  const toSample = (e: PointerEvent): PointerSample => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * DRAW_CANVAS_SIZE,
      y: ((e.clientY - rect.top) / rect.height) * DRAW_CANVAS_SIZE,
      t: e.timeStamp,
      // Mice report 0.5 while pressed; pens report real pressure.
      pressure: e.pointerType === 'mouse' ? 0.5 : e.pressure,
    };
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    recorder.begin(toSample(e.nativeEvent));
    onChange('live');
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!recorder.isDrawing) return;
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const ev of events.length > 0 ? events : [e.nativeEvent]) recorder.extend(toSample(ev));
    onChange('live');
  };

  const onPointerUp = () => {
    if (!recorder.isDrawing) return;
    recorder.end();
    onChange('commit');
  };

  const onPointerCancel = () => {
    recorder.cancel();
    onChange('commit');
  };

  return (
    <canvas
      ref={canvasRef}
      className="block aspect-square w-full cursor-crosshair touch-none select-none"
      aria-label="Drawing canvas: draw a weapon with your mouse, finger or stylus"
      role="img"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onContextMenu={(e) => e.preventDefault()}
    />
  );
}
