type Written = Promise<{ ok: boolean } | undefined>;

export type SetValue = (value: string) => void | Written;

// A value the page shows and the source does not have yet.
export type Trial = {
  show: (value: string) => void;
  keep: (value: string) => Written;
  drop: () => void;
};
