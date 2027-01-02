// What every container of ours may reach. Each builds untrusted code, so it
// holds no secret, and its network is the package registries and the repository
// host.
export const HOSTS = [
  "github.com",
  "codeload.github.com",
  "registry.npmjs.org",
  "registry.yarnpkg.com",
];

// The entrypoint that runs `command` with Cloudflare's CA trusted: egress is
// filtered by host, which needs HTTPS intercepted. Node, git and Bun each trust
// a different store, so each is pointed at one bundle.
export const trusting = (command: string): string[] => [
  "sh",
  "-c",
  [
    "cat /etc/ssl/certs/ca-certificates.crt /etc/cloudflare/certs/cloudflare-containers-ca.crt > /tmp/ca.pem",
    "export SSL_CERT_FILE=/tmp/ca.pem GIT_SSL_CAINFO=/tmp/ca.pem NODE_EXTRA_CA_CERTS=/tmp/ca.pem",
    `exec ${command}`,
  ].join(" && "),
];

// A cold start pulls a large image, longer than the default wait for the port.
export const COLD_START = { instanceGetTimeoutMS: 180_000, portReadyTimeoutMS: 180_000 };
