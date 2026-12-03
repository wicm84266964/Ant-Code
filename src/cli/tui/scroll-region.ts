/**
 * Scroll offsets in the TUI are measured from the bottom of the region:
 * 0 means pinned to the latest content, larger values mean the user is
 * reading older rows above the bottom.
 */
export function createScrollableRegion(options: Record<string, unknown> = {}) {
  const totalRows = Math.max(0, Number(options.totalRows) || 0);
  const visibleRows = Math.max(1, Number(options.visibleRows) || 1);
  const maxOffset = Math.max(0, totalRows - visibleRows);
  const offset = clampOffset(options.offset, maxOffset);

  return {
    totalRows,
    visibleRows,
    offset,
    maxOffset,
    isPinnedToBottom: offset === 0,
    newContentWhileScrolledUp: offset > 0,
    visibleRange: visibleRange({ totalRows, visibleRows, offset }),
    scrollBy(rows: unknown) {
      return clampOffset(offset + Number(rows || 0), maxOffset);
    },
    scrollToBottom() {
      return 0;
    },
    scrollToTop() {
      return maxOffset;
    }
  };
}

export function clampOffset(value: unknown, maxOffset: unknown) {
  const max = Math.max(0, Number(maxOffset) || 0);
  return Math.min(max, Math.max(0, Number(value) || 0));
}

export function scrollBarGeometry(viewport: { totalRows?: number; lastRow?: number; firstRow?: number }, height: number) {
  const totalRows = viewport.totalRows ?? 0;
  if (height < 1 || totalRows <= height) return null;
  const maxOffset = totalRows - height;
  const thumbRows = Math.max(1, Math.min(height - 1, Math.round(height * height / totalRows)));
  const travel = height - thumbRows;
  const thumbStart = Math.round(((viewport.firstRow ?? 1) - 1) / maxOffset * travel);
  return { height, thumbRows, thumbStart, travel, maxOffset };
}

export type ScrollBarTarget = NonNullable<ReturnType<typeof scrollBarGeometry>> & { x: number; top: number };

export function visibleRange(options: Record<string, unknown> = {}) {
  const totalRows = Math.max(0, Number(options.totalRows) || 0);
  const visibleRows = Math.max(1, Number(options.visibleRows) || 1);
  const offset = clampOffset(options.offset, Math.max(0, totalRows - visibleRows));
  const end = Math.max(0, totalRows - offset);
  const start = Math.max(0, end - visibleRows);
  return {
    firstRow: totalRows === 0 ? 0 : start + 1,
    lastRow: end
  };
}
