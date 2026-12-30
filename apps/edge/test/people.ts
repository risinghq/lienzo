export const TEAM = "acme";

const acme = {
  id: 7,
  account: { login: TEAM },
  html_url: "https://github.com/organizations/acme/settings/installations/7",
  repository_selection: "selected",
};

// What GitHub answers about the person `gho_<name>` is a token of. The App is
// installed on acme, whose people are everyone but zoe. Undefined for a call
// that is not about the person.
export function answerAbout(url: string, init?: RequestInit): Response | undefined {
  const authorization = new Headers(init?.headers).get("authorization") ?? "";
  const login = authorization.replace("Bearer gho_", "");

  if (url.endsWith("/user")) return Response.json({ login, id: login.length });
  if (url.includes("/user/installations?")) {
    return Response.json({ installations: login === "zoe" ? [] : [acme] });
  }

  return undefined;
}
