import path from "node:path";
import {
  client,
  methods,
  ndJsonStream,
  PROTOCOL_VERSION,
  type NewSessionRequest,
  RequestError,
  type SessionUpdate,
  type ToolCallUpdate,
} from "@agentclientprotocol/sdk";
import type { Given } from "../serve/files.ts";
import { imageFrom, type Block } from "../serve/images.ts";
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
  note: number;
  prompt: string;
  // The file of a PNG of what the prompt is about. The prompt waits for it, so
  // that the agent changes nothing before it is drawn.
  picture: Promise<string | undefined>;
  // The images of the note's thread, and its files, which the agent may read.
  images: Promise<Block[]>;
  files: Promise<Given[]>;
  // Hears each tool call the agent makes, with all it told of it so far.
  heard: (call: ToolCallUpdate) => void;
  // Has the canvas hold files for the note before the agent writes them.
  hold: (files: string[]) => Promise<boolean>;
};

export type Run = {
  // The agent's last message. Rejects with what went wrong.
  said: Promise<string>;
  stop: () => void;
};

// The MCP server gives the agent its name, so that the canvas shows one name
// for the note it took and for its edits, and the note's number, so that the
// files they write are held for it. It leaves out the commands that commit: that
// stays with a person.
const serverOf = (name: string, canvas: string, note: number) => ({
  name: "lienzo",
  command: process.execPath,
  args: [
    ...[CLI, "mcp", "--canvas", canvas, "--as", name],
    ...["--note", `${note}`, "--commits", "no"],
  ],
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

const UNSEEN =
  "The thread names images that you cannot be shown. When the note cannot be done without them, ask with note.reply what they show.";

async function shownTo(file: string): Promise<Block[]> {
  return [
    { type: "text", text: "This is how it looks now:" },
    { type: "image", ...(await imageFrom(Bun.file(file))) },
  ];
}

// What goes with the prompt, for an agent that takes images or does not.
async function besides(start: Start, takesImages: boolean): Promise<Block[]> {
  const [drawn, images, files] = await Promise.all([start.picture, start.images, start.files]);
  const texts = files.map(({ text }): Block => ({ type: "text", text }));
  if (!takesImages) return images.length > 0 ? [...texts, { type: "text", text: UNSEEN }] : texts;

  return [...(drawn ? await shownTo(drawn) : []), ...texts, ...images];
}

// Runs an agent for one prompt, from the root of the project.
export function runAgent(start: Start): Run {
  const { launch, root, canvas, note, prompt, heard, hold } = start;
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
    .onRequest(methods.client.session.requestPermission, async ({ params }) =>
      permit({
        root,
        sandboxed: launch.sandboxed ?? false,
        call: calls.merged(params.toolCall),
        options: params.options,
        given: (await start.files).map((file) => file.path),
        hold,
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
        mcpServers: [serverOf(launch.name, canvas, note)],
        _meta: launch.meta,
      };
      // Claude reads nothing outside the folders of its session, and lienzo is
      // not asked.
      if (agentCapabilities?.sessionCapabilities?.additionalDirectories) {
        session.additionalDirectories = (await start.files).map((file) => path.dirname(file.path));
      }
      const { sessionId } = await peer.request(methods.agent.session.new, session);
      const takesImages = agentCapabilities?.promptCapabilities?.image ?? false;
      await peer.request(methods.agent.session.prompt, {
        sessionId,
        prompt: [{ type: "text", text: prompt }, ...(await besides(start, takesImages))],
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
