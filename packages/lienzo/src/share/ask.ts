import readline from "node:readline/promises";
import type { Approve } from "./consent.ts";

export function askOnTerminal(input: NodeJS.ReadStream, output: NodeJS.WriteStream): Approve {
  let turn: Promise<unknown> = Promise.resolve();

  return (command, message) => {
    if (!input.isTTY) return Promise.resolve(false);

    const answered = turn.then(async () => {
      const terminal = readline.createInterface({ input, output });
      // A control character could rewrite the question on the terminal.
      const subject = message.split("\n")[0]!.replace(/\p{Cc}/gu, "") || command;
      const answer = await terminal.question(
        `designer asks for ${command}: "${subject}". Accept? [y/N] `,
      );
      terminal.close();

      return answer.trim().toLowerCase() === "y";
    });
    turn = answered.catch(() => undefined);

    return answered;
  };
}
