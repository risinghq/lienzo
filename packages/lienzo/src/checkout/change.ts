// A file that differs from the commit it was checked out at. `content` is null
// for a deleted one, and `encoding` is set when the file is not text.
export type Change = {
  path: string;
  content: string | null;
  encoding?: "base64";
  isExecutable?: true;
};
