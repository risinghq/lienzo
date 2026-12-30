// Why a component cannot be placed: the required props lienzo cannot make up.
export const needsFromCode = (missing: string[]) =>
  missing.length > 0 ? `Needs ${missing.join(", ")} from code` : undefined;
