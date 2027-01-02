import type { Change } from "@risinghq/lienzo/checkout/change";

// A file's name may hold anything, as `app/[id]/page.tsx` does, but its path
// stays inside the repository.
const isInside = (path: unknown) =>
  typeof path === "string" &&
  path.split("/").every((part) => !["", ".", "..", ".git"].includes(part));

const isChange = (value: unknown): value is Change => {
  const { path, content, encoding } = (value ?? {}) as Partial<Change>;

  return (
    isInside(path) &&
    (content === null || typeof content === "string") &&
    (encoding === undefined || encoding === "base64")
  );
};

// The changed files a caller or a container names, or undefined when they are
// not ones. A container runs the project's code, so what it says is checked.
export const changesIn = (value: unknown): Change[] | undefined =>
  Array.isArray(value) && value.every(isChange) ? value : undefined;
