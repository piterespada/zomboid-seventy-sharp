/** Label bounds in CSS pixels, independent of canvas pixel density. */
export type LabelBox = { left: number; right: number; top: number; bottom: number };

export const overlapsLabel = (a: LabelBox, b: LabelBox) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
