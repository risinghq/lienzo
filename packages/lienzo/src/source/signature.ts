import type { Node } from "./estree.ts";

// The props a component takes: their type, and the pattern that reads them.
// `stated` are props the code declares by value, and `defaults` the object that
// gives some of them a value when a tag does not.
export type Signature = { type?: Node; pattern?: Node; stated?: Node; defaults?: Node };
