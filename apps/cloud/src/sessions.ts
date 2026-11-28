import type { User } from "./github.ts";

// What a sandbox runs: the repository's branch, and the folder in it that
// holds the project, with the env values its lienzo.json asks for. The token
// is the user's, so the sandbox acts as them.
export type Spec = {
  repo: string;
  branch: string;
  folder: string;
  user: User;
  token: string;
  env: Record<string, string>;
};

// A running sandbox: where its canvas answers, and how to end it.
export type Sandbox = { target: URL; stop(): Promise<void> };

export type Driver = {
  // The env names every sandbox gets from the driver, over a project's own.
  provides: readonly string[];
  // Resolves once the canvas answers, or rejects with why it never will.
  start(spec: Spec): Promise<Sandbox>;
  // Removes every sandbox this driver started before.
  clear(): Promise<void>;
};

export type Session = {
  id: string;
  owner: number;
  repo: string;
  branch: string;
  folder: string;
  state: "starting" | "ready" | "failed";
  reason?: string;
  sandbox?: Sandbox;
};

// The sessions the cloud runs. Each ends when its token expires, since the
// sandbox holds that token and cannot take a new one.
export class Sessions {
  private readonly all = new Map<string, Session>();
  private readonly timers = new Map<string, Timer>();

  constructor(
    private readonly driver: Driver,
    private readonly limit: number,
  ) {}

  get provides(): readonly string[] {
    return this.driver.provides;
  }

  of(owner: number): Session[] {
    return [...this.all.values()].filter((session) => session.owner === owner);
  }

  get(id: string, owner: number): Session | undefined {
    const session = this.all.get(id);

    return session?.owner === owner ? session : undefined;
  }

  // Starts a session and returns it at once, starting; it turns ready or
  // failed when the sandbox answers or gives up.
  start(spec: Spec, expires: number): Session {
    const live = [...this.all.values()].filter((session) => session.state !== "failed");
    if (live.length >= this.limit) {
      throw new Error(`the server runs ${this.limit} sessions already; stop one first`);
    }

    const { repo, branch, folder, user } = spec;
    const session: Session = {
      id: crypto.randomUUID(),
      owner: user.id,
      repo,
      branch,
      folder,
      state: "starting",
    };
    this.all.set(session.id, session);
    this.timers.set(
      session.id,
      setTimeout(() => void this.stop(session.id), Math.max(0, expires - Date.now())),
    );

    this.driver.start(spec).then(
      async (sandbox) => {
        if (!this.all.has(session.id)) return sandbox.stop();
        Object.assign(session, { state: "ready", sandbox });
      },
      (error: unknown) => {
        Object.assign(session, { state: "failed", reason: String((error as Error).message) });
      },
    );

    return session;
  }

  async stop(id: string): Promise<void> {
    const session = this.all.get(id);
    if (!session) return;
    this.all.delete(id);
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
    await session.sandbox?.stop();
  }

  async stopAll(): Promise<void> {
    await Promise.all([...this.all.keys()].map((id) => this.stop(id)));
  }
}
