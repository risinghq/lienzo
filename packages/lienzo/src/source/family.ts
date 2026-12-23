// The files whose components can stand in each other: every JSX file, or those
// of one extension.
export function familyOf(file: string): string {
  const extension = /\.\w+$/.exec(file)?.[0] ?? "";

  return /^\.[jt]sx$/.test(extension) ? "jsx" : extension.slice(1);
}
