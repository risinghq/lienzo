type Lockfile = {
  name: string;
  manager: string;

  // What installs exactly what the file locks. Absent where the right command
  // depends on the manager's version.
  install?: string;
};

// Each lockfile lienzo knows. The first one a project has is its own.
export const LOCKFILES: Lockfile[] = [
  { name: "bun.lock", manager: "bun", install: "bun install --frozen-lockfile" },
  { name: "bun.lockb", manager: "bun", install: "bun install --frozen-lockfile" },
  { name: "package-lock.json", manager: "npm", install: "npm ci" },
  { name: "pnpm-lock.yaml", manager: "pnpm" },
  { name: "yarn.lock", manager: "yarn" },
];
