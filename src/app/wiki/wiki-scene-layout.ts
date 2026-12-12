export interface PartTensor {
  id: string;
  name: string;
  kind: "data" | "weight";
  comp: string;
  rows: { n: number; unit: string };
  cols: number;
  shape: number[];
  deck: { n: number; kind: string } | null;
}

export interface PartBlock {
  id: string;
  t: PartTensor;
  kind: "data" | "weight";
  comp: string;
  orient: "col" | "row" | "wl" | "wt" | "rod" | "bar";
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
  div: [number, number, number];
  cut: [number, number, number];
  alt: string | null;
}

export function tokenFocus(block: PartBlock): [number[], number[]] {
  const [x, y, z] = block.div;
  return block.orient === "row"
    ? [
        [0, 5, 0],
        [x, 6, z],
      ]
    : [
        [5, 0, 0],
        [6, y, z],
      ];
}
