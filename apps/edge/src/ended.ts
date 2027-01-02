// A session is one clone in one container, and its disk goes when the container
// stops: when nobody uses it, after a crash, or on a deploy of a new image. So a
// stopped session has ended. A container started again would hold no project, and
// what was changed waits as a draft for the next session (drafts.ts).
//
// The object behind a session answers with this, and the edge draws the page a
// person sees. The header tells it apart from a 410 of the project's own.
const ENDED = "x-lienzo-ended";

export const ended = () =>
  new Response("This session has ended. Open the project again from lienzo.", {
    status: 410,
    headers: { [ENDED]: "1" },
  });

export const hasEnded = (response: Response) => response.headers.has(ENDED);
