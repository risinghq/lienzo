// An edit a command made, kept so it can be undone. A structure edit keeps the
// ids of the elements selected before it and of those selected after it, so undo
// and redo select them again.
export type Change = {
  file: string;

  // Its text, or undefined where the file is not there.
  before?: string;
  after?: string;

  at?: { before: string[]; after: string[] };

  // Whether the texts hold one character per byte, for a file that was copied
  // in and may not be text.
  bytes?: boolean;
};

// Who made an edit: a person at the canvas, or an agent through MCP.
export type Actor = "human" | "agent";

// What some work did to a file as bytes, none where the file is not there.
export type Worked = { file: string; before?: Uint8Array; after?: Uint8Array };

// What a step was, for the person who reads the history.
export type About = { title: string; agent?: string };
