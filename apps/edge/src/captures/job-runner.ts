import { Container } from "@cloudflare/containers";
import { COLD_START, HOSTS, trusting } from "../lib/container-network.ts";

// One container per job. `runJob` collects the capture as soon as the job is
// done, and a container is billed until it sleeps, so it sleeps soon after. It
// does not sleep while a request is in flight.
export class JobRunner extends Container {
  defaultPort = 8080;
  sleepAfter = "1m";
  enableInternet = false;
  interceptHttps = true;
  allowedHosts = HOSTS;
  entrypoint = trusting("lienzo job-server --root /store");

  override async fetch(request: Request): Promise<Response> {
    await this.startAndWaitForPorts({ ports: this.defaultPort, cancellationOptions: COLD_START });

    return super.fetch(request);
  }
}
