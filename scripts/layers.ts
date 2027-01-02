import path from "node:path";

// The layers of each program, the lowest first. A module imports from its own
// layer and the ones before it, types included, and no modules import each
// other in a circle. A unit is a folder or a module without its extension, and
// the longest one that fits a module places it.
type Program = {
  root: string;
  layers: Record<string, string>;

  // The modules of `packages/lienzo/src` it may import: the ones that run in a
  // browser and in a Worker, with nothing of Node or Bun.
  shared?: string;
};

const PROGRAMS: Program[] = [
  {
    root: "packages/lienzo/src",
    layers: {
      words: "step protocol",
      source: "source",
      project: "project bridge",
      tools: "media cloud checkout",
      pictures: "capture mirror",
      commands: "commands",
      callers: "client share",
      agents: "attend",
      server: "serve",
      runs: "capture/snap sandbox session bench",
      entry: "job cli",
    },
  },
  {
    root: "packages/lienzo/shell/src",
    layers: {
      lib: `lib state/answer state/awaited state/listed state/queue state/told state/hidden
        state/written state/screens state/palette`,
      link: `server api state/source state/project state/notice state/problems state/history
        state/matched`,
      frames: `state/selection state/canvas-guides state/frame-layout state/frame-snap state/frames
        state/rulers state/panel state/boxes state/scrolls state/ready state/recorder state/view
        state/tier state/bridge state/point state/layers state/reveal state/pick state/contextMenu
        state/stories state/pages state/open-page`,
      source: `state/preview state/edits state/wanted state/texts state/typing state/read
        state/sizing state/spacing state/alike state/writing state/components state/classes
        state/places state/added state/look state/wrapping state/family state/tokens
        state/variations state/design state/review state/images`,
      gestures: `state/gesture state/sweep state/area state/moving state/drag state/pulling
        state/pageDrag state/frame-drag state/guides`,
      features: `state/live state/pictures state/steps state/file-drag state/people state/notes
        state/agents state/answers state/states state/tracking state/frame-actions
        state/clipboard`,
      whole: "state/actions state/keys state/hearing channel",
      parts: "parts",
      panels: `canvas changes design flow history images insert inspector layers notes notice
        problems side stories tokens tools`,
      entry: "Broken App main",
    },
    shared: `step protocol bridge/protocol bridge/chord bridge/links source/family source/location
      mirror/apply mirror/transport`,
  },
  {
    root: "apps/edge/src",
    layers: {
      lib: `tokens cookies session-state network github events streams refuse epoch control ended
        relay r2store runner review form propose share-menu changed container-network host-callers`,
      records: "db drafts inspect installations branches hours claims members reach",
      views: "views session-view",
      people: "login accounts",
      things: "projects join hosts sessions keep session-runner job-runner room shares env",
      routes: "access captures proposals sample session-pages pages",
      entry: "worker index",
    },
    shared: `step protocol project/config project/detect capture/compare capture/store
      capture/manifest checkout/change mirror/transport share/frame`,
  },
];

const SHARED_ROOT = "packages/lienzo/src";

// How the edge names the shared modules, through the package's exports.
const PACKAGE = "@risinghq/lienzo/";

const IMPORT = /(?:\bfrom|\bimport|\bimport\()\s*"([^"]+)"/g;

const words = (text: string) => text.split(/\s+/);
const moduleOf = (file: string) => file.replace(/\.tsx?$/, "");

const { exports: exported } = (await Bun.file("packages/lienzo/package.json").json()) as {
  exports: Record<string, string>;
};

// The file that an import names, from the root of the repository. Undefined for
// another package and for what is not code.
function targetOf(file: string, specifier: string): string | undefined {
  if (specifier.startsWith(PACKAGE)) {
    const entry = exported[`./${specifier.slice(PACKAGE.length)}`];

    return entry && path.join("packages/lienzo", entry);
  }

  return /^\..*\.tsx?$/.test(specifier) ? path.join(path.dirname(file), specifier) : undefined;
}

async function importsOf(file: string): Promise<string[]> {
  const text = await Bun.file(file).text();

  return [...text.matchAll(IMPORT)].flatMap(([, specifier]) => targetOf(file, specifier!) ?? []);
}

// The modules of one circle of imports, or undefined where there is none.
function circleIn(imports: Map<string, string[]>): string[] | undefined {
  const finished = new Set<string>();

  function follow(file: string, trail: string[]): string[] | undefined {
    if (trail.includes(file)) return [...trail.slice(trail.indexOf(file)), file];
    if (finished.has(file)) return undefined;

    for (const next of imports.get(file) ?? []) {
      const circle = follow(next, [...trail, file]);
      if (circle) return circle;
    }
    finished.add(file);

    return undefined;
  }

  for (const file of imports.keys()) {
    const circle = follow(file, []);
    if (circle) return circle;
  }

  return undefined;
}

async function faultsOf({ root, layers, shared }: Program): Promise<string[]> {
  const names = Object.keys(layers);
  const levels = new Map(
    Object.values(layers).flatMap((units, level) => words(units).map((unit) => [unit, level])),
  );

  function levelOf(file: string): number | undefined {
    let unit = moduleOf(path.relative(root, file));
    while (unit !== "." && !levels.has(unit)) unit = path.dirname(unit);

    return levels.get(unit);
  }

  function faultOf(file: string, target: string): string | undefined {
    const level = levelOf(file);
    if (level === undefined) return undefined;

    if (!target.startsWith(`${root}/`)) {
      const isShared = words(shared ?? "").includes(moduleOf(path.relative(SHARED_ROOT, target)));

      return isShared ? undefined : `${file} imports ${target}, which it does not share`;
    }

    const above = levelOf(target);
    if (above === undefined || above <= level) return undefined;

    return `${file} (${names[level]}) imports ${target} (${names[above]}), a layer above it`;
  }

  const files = [...new Bun.Glob("**/*.{ts,tsx}").scanSync(root)].map((file) =>
    path.join(root, file),
  );
  const imports = new Map(
    await Promise.all(files.map(async (file) => [file, await importsOf(file)] as const)),
  );

  const unplaced = files.filter((file) => levelOf(file) === undefined);
  const wrong = [...imports].flatMap(([file, targets]) =>
    targets.flatMap((target) => faultOf(file, target) ?? []),
  );
  const circle = circleIn(imports);

  return [
    ...unplaced.map((file) => `${file} has no layer in scripts/layers.ts`),
    ...wrong,
    ...(circle ? [`a circle of imports: ${circle.join(" -> ")}`] : []),
  ];
}

const faults = (await Promise.all(PROGRAMS.map(faultsOf))).flat();

for (const fault of faults) console.error(fault);
if (faults.length > 0) process.exit(1);
