export type Attrs = [name: string, value: string][];

export type Tree =
  | { i: number; x: string }
  | { i: number; t: string; n?: string; a: Attrs; c: Tree[] };

export type Child = { ref: number } | Tree;

export type Op =
  | { op: "attr"; i: number; name: string; value: string | null }
  | { op: "text"; i: number; x: string }
  | { op: "children"; i: number; list: Child[] }
  | { op: "css"; i: number; x: string }
  | { op: "adopted"; sheets: string[] };

export type Snapshot = {
  kind: "snapshot";
  href: string;
  root: Tree;
  adopted: string[];
};

export type Batch = { kind: "batch"; ops: Op[] };

export type Packet = Snapshot | Batch;
