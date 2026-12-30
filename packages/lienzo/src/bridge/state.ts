import { ATTRIBUTE } from "../protocol.ts";
import type { AnimationInfo, ForcedState, Ref } from "./protocol.ts";
import { isStilled, keepAsSet } from "./still.ts";

const FORCE = "data-lz-force";
const FORCING = /:(hover|focus-visible|focus-within|focus|active)(?![\w-])/g;
const HOVER_ONLY_MEDIA = /^\(\s*(any-)?hover\s*:\s*hover\s*\)$/;
const INHERITED_BY_ANCESTORS = new Set<ForcedState>(["hover", "active"]);

const veil = document.createElement("style");
let forced: { node: Element; states: ForcedState[] } | null = null;

const ids = new WeakMap<Animation, number>();
let lastId = 0;

function forcedRule(rule: CSSStyleRule): string | null {
  const selector = rule.selectorText.replace(FORCING, `[${FORCE}~="$1"]`);

  return selector === rule.selectorText ? null : `${selector}{${rule.style.cssText}}`;
}

function forcedRules(rules: CSSRuleList): string {
  return [...rules]
    .map((rule) => {
      if (rule instanceof CSSStyleRule) return forcedRule(rule) ?? "";

      if (rule instanceof CSSMediaRule) {
        const inner = forcedRules(rule.cssRules);
        if (!inner) return "";

        return HOVER_ONLY_MEDIA.test(rule.conditionText)
          ? inner
          : `@media ${rule.conditionText}{${inner}}`;
      }

      if (rule instanceof CSSSupportsRule) {
        const inner = forcedRules(rule.cssRules);

        return inner && `@supports ${rule.conditionText}{${inner}}`;
      }

      if (rule instanceof CSSContainerRule) {
        const inner = forcedRules(rule.cssRules);

        return inner && `@container ${rule.conditionText}{${inner}}`;
      }

      return rule instanceof CSSLayerBlockRule ? forcedRules(rule.cssRules) : "";
    })
    .join("");
}

function mirroredSheets(): string {
  return [...document.styleSheets]
    .map((sheet) => {
      try {
        return forcedRules(sheet.cssRules);
      } catch {
        return "";
      }
    })
    .join("");
}

function mark(node: Element, states: ForcedState[]) {
  const own = states.join(" ");
  if (own) node.setAttribute(FORCE, own);
  else node.removeAttribute(FORCE);
}

function clear() {
  for (const node of document.querySelectorAll(`[${FORCE}]`)) node.removeAttribute(FORCE);
}

function within(states: ForcedState[]): ForcedState[] {
  const inherited = states.filter((state) => INHERITED_BY_ANCESTORS.has(state));
  const focused = states.some((state) => state.startsWith("focus"));

  return focused ? [...inherited, "focus-within"] : inherited;
}

export function force(node: Element | null, states: ForcedState[]) {
  clear();
  forced = node && states.length > 0 ? { node, states } : null;

  if (forced) {
    mark(forced.node, forced.states);
    const above = within(forced.states);
    for (let parent = forced.node.parentElement; parent; parent = parent.parentElement) {
      mark(parent, above);
    }
  }

  refreshForced();
}

export function refreshForced() {
  const text = forced ? mirroredSheets() : "";
  if (veil.textContent !== text) veil.textContent = text;
  if (!veil.isConnected && text) document.head.append(veil);
}

function nameOf(animation: Animation): string {
  if (animation instanceof CSSAnimation) return animation.animationName;
  if (animation instanceof CSSTransition) return animation.transitionProperty;

  return animation.id || "script";
}

function kindOf(animation: Animation): AnimationInfo["kind"] {
  if (animation instanceof CSSAnimation) return "css-animation";

  return animation instanceof CSSTransition ? "css-transition" : "script";
}

function targetOf(animation: Animation, refOf: (node: Element) => Ref | null): Ref | null {
  const target = (animation.effect as KeyframeEffect | null)?.target;

  return target && target.closest(`[${ATTRIBUTE}]`) ? refOf(target) : null;
}

function idOf(animation: Animation): number {
  const known = ids.get(animation);
  if (known !== undefined) return known;

  ids.set(animation, ++lastId);

  return lastId;
}

function endsIn(animation: Animation): number | null {
  if (animation.playState !== "running") return null;

  const end = Number(animation.effect?.getComputedTiming().endTime);
  const left = (end - Number(animation.currentTime)) / animation.playbackRate;

  return Number.isFinite(left) && left > 0 ? left : null;
}

// A transition on its way is over before a person can reach for it. One that is
// paused stays.
const isPassing = (animation: Animation) =>
  animation instanceof CSSTransition && animation.playState !== "paused";

const listed = () => document.getAnimations().filter((animation) => !isPassing(animation));

export function animationsOf(refOf: (node: Element) => Ref | null): AnimationInfo[] {
  return listed().map((animation) => {
    const timing = animation.effect?.getComputedTiming();

    return {
      id: idOf(animation),
      name: nameOf(animation),
      kind: kindOf(animation),
      target: targetOf(animation, refOf),
      duration: typeof timing?.duration === "number" ? timing.duration : 0,
      delay: timing?.delay ?? 0,
      iterations: timing?.iterations ?? 1,
      time: Number(animation.currentTime ?? 0),
      endsIn: endsIn(animation),
      paused: animation.playState === "paused" && !isStilled(animation),
    };
  });
}

export function scrub(id: number, time: number) {
  const animation = document.getAnimations().find((one) => ids.get(one) === id);
  if (!animation) throw new Error(`no animation ${id}`);

  keepAsSet(animation);
  animation.pause();
  animation.currentTime = time;
}

export function playback(paused: boolean) {
  for (const animation of document.getAnimations()) {
    keepAsSet(animation);
    if (paused) animation.pause();
    else animation.play();
  }
}
