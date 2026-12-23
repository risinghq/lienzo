import path from "node:path";
import {
  client,
  type ContentBlock,
  methods,
  ndJsonStream,
  PROTOCOL_VERSION,
  type NewSessionRequest,
  RequestError,
  type SessionUpdate,
  type ToolCallUpdate,
} from "@agentclientprotocol/sdk";
import type { Launch } from "./agents.ts";
import { permit } from "./permission.ts";

const CLI = path.resolve(import.meta.dir, "../cli.ts");

// How long an agent that was told to stop may take before it is killed.
const PATIENCE_MS = 3_000;

// How long after its connection closes an agent may take to exit.
const CLOSING_MS = 500;

const LOG_LINES = 3;

type Start = {
  launch: Launch;
  root: string;
  canvas: string;
  prompt: string;
  // The file of a PNG of what the prompt is about. The prompt waits for it, so
  // that the agent changes nothing before it is drawn.
  picture: Promise<string | undefined>;
  // Hears each tool call the agent makes, with all it told of it so far.
  heard: (call: ToolCallUpdate) => void;
};

export type Run = {
  // The agent's last message. Rejects with what went wrong.
  said: Promise<string>;
  stop: () => void;
};

// The MCP server gives the agent its name, so that the canvas shows one name
// for the note it took and for its edits. It leaves out the commands that
// commit: that stays with a person.
const serverOf = (name: string, canvas: string) => ({
  name: "lienzo",
  command: process.execPath,
  args: [CLI, "mcp", "--canvas", canvas, "--as", name, "--commits", "no"],
  env: [],
});

// Keeps the words after the agent's last tool call, or the last it said before.
function lastWords() {
  let words = "";
  let over = false;

  return {
    hear(update: SessionUpdate) {
      if (update.sessionUpdate === "tool_call") over = true;
      if (update.sessionUpdate !== "agent_message_chunk" || update.content.type !== "text") return;
      if (over) words = "";
      over = false;
      words += update.content.text;
    },
    said: () => words.trim(),
  };
}

// What the agent told of each tool call. A request for permission can name the
// call by its id alone.
function toolCalls(heard: Start["heard"]) {
  const calls = new Map<string, ToolCallUpdate>();
  const merged = (update: ToolCallUpdate): ToolCallUpdate => ({
    ...calls.get(update.toolCallId),
    ...update,
    _meta: { ...calls.get(update.toolCallId)?._meta, ...update._meta },
  });

  return {
    merged,
    hear(update: SessionUpdate) {
      if (update.sessionUpdate !== "tool_call" && update.sessionUpdate !== "tool_call_update")
        return;
      const call = merged(update);
      calls.set(update.toolCallId, call);
      if (call.status !== "completed" && call.status !== "failed") heard(call);
    },
  };
}

async function shownTo(file: string): Promise<ContentBlock[]> {
  const data = Buffer.from(await Bun.file(file).arrayBuffer()).toString("base64");

  return [
    { type: "text", text: "This is how it looks now:" },
    { type: "image", mimeType: "image/png", data },
  ];
}

// Runs an agent for one prompt, from the root of the project.
export function runAgent({ launch, root, canvas, prompt, picture, heard }: Start): Run {
  const agent = Bun.spawn(launch.command, {
    cwd: root,
    env: { ...process.env, ...launch.env },
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });
  const errors = new Response(agent.stderr).text();
  const input = new WritableStream<Uint8Array>({
    async write(chunk) {
      agent.stdin.write(chunk);
      await agent.stdin.flush();
    },
  });

  function stop() {
    agent.kill();
    const late = setTimeout(() => agent.kill("SIGKILL"), PATIENCE_MS);
    void agent.exited.then(() => clearTimeout(late));
  }

  const words = lastWords();
  const calls = toolCalls(heard);
  const talk = client({ name: "lienzo" })
    .onNotification(methods.client.session.update, ({ params }) => {
      words.hear(params.update);
      calls.hear(params.update);
    })
    .onRequest(methods.client.session.requestPermission, ({ params }) =>
      permit({
        root,
        sandboxed: launch.sandboxed ?? false,
        call: calls.merged(params.toolCall),
        options: params.options,
      }),
    )
    .connectWith(ndJsonStream(input, agent.stdout), async (peer) => {
      const { agentCapabilities } = await peer.request(methods.agent.initialize, {
        protocolVersion: PROTOCOL_VERSION,
        clientCapabilities: {},
        clientInfo: { name: "lienzo", version: "0.0.0" },
      });
      const session: NewSessionRequest = {
        cwd: root,
        mcpServers: [serverOf(launch.name, canvas)],
        _meta: launch.meta,
      };
      const { sessionId } = await peer.request(methods.agent.session.new, session);
      const file = await picture;
      const seen = file && agentCapabilities?.promptCapabilities?.image ? await shownTo(file) : [];
      await peer.request(methods.agent.session.prompt, {
        sessionId,
        prompt: [{ type: "text", text: prompt }, ...seen],
      });
    });

  // An agent answers a request with its error, or exits, and then only its code
  // and the end of its log say why.
  async function explain(error: unknown): Promise<never> {
    if (error instanceof RequestError) throw error;
    const code = await Promise.race([agent.exited, Bun.sleep(CLOSING_MS)]);
    if (code === undefined) throw error;

    throw new Error(
      `it exited with code ${code}\n${(await errors).trim().split("\n").slice(-LOG_LINES).join("\n")}`.trim(),
    );
  }

  const said = talk
    .catch(explain)
    .then(words.said)
    .finally(async () => {
      stop();
      await agent.exited;
    });

  return { said, stop };
}
