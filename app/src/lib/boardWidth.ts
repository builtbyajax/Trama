export const boardColumnWidths = {
  compact: { target: 5, max: 300 },
  standard: { target: 4, max: 460 },
  wide: { target: 3, max: 560 },
} as const;

export type BoardColumnWidth = keyof typeof boardColumnWidths;

export const boardColumnMin = 184;
export const boardColumnGap = 8;

export function readBoardColumnWidth(saved: string | null): BoardColumnWidth {
  return saved === "compact" || saved === "wide" ? saved : "standard";
}

export function boardColumnBasis(preset: BoardColumnWidth) {
  const { target, max } = boardColumnWidths[preset];
  const gaps = boardColumnGap * (target - 1);
  return `clamp(${boardColumnMin}px, calc((100% - ${gaps}px) / ${target}), ${max}px)`;
}
