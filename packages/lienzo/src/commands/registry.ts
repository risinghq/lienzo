import type { Project } from "../project/project.ts";
import { clipped } from "../project/title.ts";
import type { Result } from "../protocol.ts";
import { frameList, frameReview, frameScreenshot, frameStates, selectionGet } from "./canvas.ts";
import { flowList, frameAdd, frameRemove } from "./frame.ts";
import { historyCompare, historyList, historyName, historyReturn, historyShow } from "./history.ts";
import { changeCommit, changeList, changePropose } from "./change.ts";
import { classRemove, classSet, variantSet } from "./class.ts";
import type { Command, Params } from "./command.ts";
import { componentGet, componentList, componentSet } from "./component.ts";
import { componentExtract, pageCreate, storyCreate } from "./create.ts";
import { designList, designUses } from "./design.ts";
import {
  elementDuplicate,
  elementGet,
  elementInsert,
  elementMove,
  elementOpenings,
  elementPlaces,
  elementRemove,
  elementWhere,
  elementWrap,
} from "./element.ts";
import {
  noteAdd,
  noteList,
  noteRedo,
  noteReply,
  noteResolve,
  noteStop,
  noteScreenshot,
  noteTake,
  noteUndo,
} from "./note.ts";
import { imageGet, imageInsert, imageList, imageSet } from "./image.ts";
import { componentInstalled } from "./installed.ts";
import { noteCopy } from "./note-copy.ts";
import { pageList } from "./page.ts";
import { elementCode, elementPaste } from "./paste.ts";
import { problemList } from "./problem.ts";
import { propList, propSet } from "./prop.ts";
import { ruleFind, ruleGet, ruleSet } from "./rule.ts";
import type { Dispatch } from "./stage.ts";
import { touchesOf, transactionOf } from "./transaction.ts";
import { argsGet, argsSet, storyList } from "./story.ts";
import { styleGet, styleSet } from "./style.ts";
import { textGet, textSet } from "./text.ts";
import { tokenList, tokenSet } from "./token.ts";
import { variationKeep, variationOpen } from "./variation.ts";

const dispatch: Dispatch = (project, name, params) => run(project, name, params);

// Every command lienzo has. A new one is added here and nowhere else.
export const commands: Command[] = [
  elementGet,
  elementWhere,
  elementDuplicate,
  elementMove,
  elementWrap,
  elementInsert,
  elementOpenings,
  elementPlaces,
  elementRemove,
  elementCode,
  elementPaste,
  imageList,
  imageGet,
  imageInsert,
  imageSet,
  classSet,
  classRemove,
  variantSet,
  pageList,
  pageCreate,
  storyCreate,
  componentExtract,
  componentList,
  componentInstalled,
  componentGet,
  componentSet,
  textGet,
  textSet,
  propList,
  propSet,
  ruleGet,
  ruleSet,
  ruleFind,
  styleGet,
  styleSet,
  tokenList,
  tokenSet,
  designList,
  designUses,
  selectionGet,
  frameList,
  frameAdd,
  frameRemove,
  frameScreenshot,
  frameStates,
  frameReview,
  flowList,
  variationOpen,
  variationKeep,
  noteAdd,
  noteList,
  noteTake,
  noteCopy,
  noteReply,
  noteResolve,
  noteStop,
  noteUndo,
  noteRedo,
  noteScreenshot,
  changeList,
  changeCommit,
  changePropose,
  historyList,
  historyShow,
  historyCompare,
  historyName,
  historyReturn,
  problemList,
  storyList,
  argsGet,
  argsSet,
  touchesOf(dispatch),
  transactionOf(dispatch, titleOf),
];

const named = (name: string) => commands.find((candidate) => candidate.name === name);

// What a run of the command is called in the history.
export function titleOf(name: string, params: Params): string {
  return clipped(named(name)?.title?.(params) ?? "Edit");
}

// Whether the command only reads, so a list of calls may hold it.
export const isRead = (name: string) => named(name)?.reads === true;

// Whether the command may run while others do.
export const isBeside = (name: string) => named(name)?.beside === true;

// Runs a command by name. Bad input is a refusal, like an edit with no span.
export async function run(project: Project, name: string, params: Params): Promise<Result> {
  const command = named(name);
  if (!command) return { ok: false, reason: `no command "${name}"` };

  try {
    return await command.run(project, params);
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}
