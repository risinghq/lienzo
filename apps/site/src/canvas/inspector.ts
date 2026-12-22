import { isActive, variantAt } from "./classes.ts";
import { nodesOf } from "./doc.ts";
import type { Selection } from "./frame.ts";
import type { Store } from "./store.ts";

type Scale = { name: string; prefix: string; steps: string[] };

const PADDING: Scale = { name: "Padding", prefix: "p-", steps: ["2", "4", "6", "8", "14"] };
const GAP: Scale = { name: "Gap", prefix: "gap-", steps: ["2", "4", "6", "8", "12"] };
const TEXT: Scale = { name: "Text", prefix: "text-", steps: ["4xl", "5xl", "6xl", "7xl", "8xl"] };
const SMALL: Scale = { name: "Text", prefix: "text-", steps: ["sm", "base", "lg", "xl", "2xl"] };
const RADIUS: Scale = {
  name: "Radius",
  prefix: "rounded-",
  steps: ["none", "md", "xl", "full"],
};

function scalesFor(classes: string[]): Scale[] {
  if (classes.includes("object-cover")) return [RADIUS];
  if (classes.includes("tracking-tight")) return [TEXT];
  if (classes.some((name) => /^(flex|grid)$/.test(name))) return [PADDING, GAP];
  return classes.some((name) => name.startsWith("p")) ? [PADDING, RADIUS] : [SMALL];
}

export type Inspector = { root: HTMLElement; select(selection: Selection): void };

export function createInspector(
  store: Store,
  { onRefuse }: { onRefuse?: (reason: string) => void } = {},
): Inspector {
  const root = document.createElement("div");
  root.className = "inspector";
  let selection: Selection | undefined;
  const nodes = nodesOf(store.doc.root);

  const press = (className: string) => {
    if (!selection) return;
    const node = nodes.find(({ id }) => id === selection!.id)!;
    if (node.computed) {
      onRefuse?.(`className of <${node.tag}> is computed, not a literal`);
      return;
    }
    store.setClass(selection.id, className, "canvas");
  };

  const render = () => {
    if (!selection) return;
    const { id, frame } = selection;
    const classes = store.state.classes[id]!;
    const variant = variantAt(frame.width);
    const active = classes.filter((name) => isActive(name, frame.width));
    const isSet = (name: string) => {
      const last = active.findLast((own) => {
        const bare = own.split(":").at(-1)!;
        const prefix = name.slice(0, name.lastIndexOf("-") + 1);
        return bare.startsWith(prefix) && scaleHolds(prefix, bare);
      });
      return last?.split(":").at(-1) === name;
    };

    for (const button of root.querySelectorAll<HTMLButtonElement>("[data-step]")) {
      const name = button.dataset.step!;
      button.setAttribute("aria-pressed", String(isSet(name)));
      button.title = `${variant}${name}`;
    }
  };

  const build = (classes: string[]) => {
    root.replaceChildren(
      ...scalesFor(classes).map(({ name, prefix, steps }) => {
        const group = document.createElement("div");
        group.className = "scale";
        group.setAttribute("role", "group");
        group.setAttribute("aria-label", name);
        const label = document.createElement("span");
        label.className = "scale-name";
        label.textContent = name;
        group.append(
          label,
          ...steps.map((step) => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "step";
            button.dataset.step = `${prefix}${step}`;
            button.textContent = step;
            button.addEventListener("click", () => {
              if (selection) press(`${variantAt(selection.frame.width)}${prefix}${step}`);
            });
            return button;
          }),
        );
        return group;
      }),
    );
  };

  store.subscribe(render);

  return {
    root,
    select(next) {
      if (next.id !== selection?.id) build(store.state.classes[next.id]!);
      selection = next;
      render();
    },
  };
}

function scaleHolds(prefix: string, name: string): boolean {
  const steps = [PADDING, GAP, TEXT, SMALL, RADIUS]
    .filter((scale) => scale.prefix === prefix)
    .flatMap((scale) => scale.steps);

  return steps.includes(name.slice(prefix.length));
}
