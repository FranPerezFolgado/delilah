// Client of delilahd's HTTP and WebSocket API. The UI gets all its data from here:
// no Tauri commands, so the same UI can run in another shell or a browser.
import { locale, t } from "./i18n";

export const DAEMON_URL: string = import.meta.env.VITE_DELILAH_URL ?? "http://127.0.0.1:7420";

export type TaskStatus =
  | { type: "queued" }
  | { type: "preparing-workspace" }
  | { type: "running" }
  | { type: "waiting-for-user" }
  | { type: "paused-by-limit"; resume_at: string }
  | { type: "done" }
  | { type: "failed"; reason: string }
  // The workspace setup failed, was cancelled or interrupted; reason is the end of its output.
  | { type: "setup-failed"; reason: string };

/** The `agent-permissions` preference: how task and project agents are launched. */
export type AgentPermissions = "auto" | "default";
/** The steps of a saving-mode task, each in its own session. */
export type Step = "plan" | "implement" | "review";
export type HandoffStage = "offered" | "saving" | "starting" | "failed" | "skipped";

/** A pending move to the next step's fresh session. */
export interface Handoff {
  to: Step;
  stage: HandoffStage;
  error?: string;
}

/** Autopilot on a task: where it is, and why it stopped if paused. */
export interface Autopilot {
  state: "running" | "paused" | "done";
  stage?: "preview" | "opening_pr";
  reason?: string;
  since: string;
  nudged?: Step;
  review_session?: string;
}

/** A task's preview process (the project's preview command). */
export interface PreviewView {
  state: "starting" | "running" | "failed";
  url?: string;
  error?: string;
  started_at: string;
}

/** The Claude model of an agent session; "default" is the account's (no `--model`). */
export type AgentModel = "opus" | "sonnet" | "opusplan" | "haiku" | "default";
export const AGENT_MODELS: AgentModel[] = ["opus", "sonnet", "opusplan", "haiku", "default"];
/** The `agent-models` preference: a model per phase. */
export type AgentModels = Record<"specify" | "plan" | "implement" | "review", AgentModel>;
/** What the preference holds until it is saved. */
export const DEFAULT_AGENT_MODELS: AgentModels = { specify: "opus", plan: "opus", implement: "sonnet", review: "sonnet" };

export interface ModelSuggestion {
  model: AgentModel;
  reason: string;
  source: "heuristic" | "claude";
}

export interface Task {
  key: string;
  /** When the task was created (RFC 3339). */
  created_at: string;
  /** When a done task got there (RFC 3339); null in any other state. */
  finished_at: string | null;
  title: string;
  project: string | null;
  /** How the task starts: `project` (the project's workflow), `prompt` (`start_message`) or `none`. */
  workflow: string;
  /** The first message when `workflow` is `prompt`; null otherwise. */
  start_message?: string | null;
  phase: string | null;
  status: TaskStatus;
  /** The agent it runs on (`api.agents`); absent: Claude. A parent task has none. */
  agent?: string;
  /** What the user keeps with the task; handed to the agent on start. */
  notes?: string | null;
  /** Backlog: where it will work once started (checkout or worktree); null if not chosen. */
  in_checkout?: boolean | null;
  /** The branch of the task's workspace; absent without a workspace (read-only). */
  branch?: string | null;
  /** The task's own model; null or absent: follow Settings. */
  model?: AgentModel | null;
  /** Saving mode: each step runs in a fresh session. */
  saving_mode: boolean;
  /** Autopilot: null when off. */
  autopilot?: Autopilot | null;
  /** CI autofix: a red PR check is forwarded to the agent to fix. Absent from an older daemon. */
  ci_autofix?: boolean;
  /** How the task's agent is shown: the chat view or its terminal. */
  view?: TaskView;
  /** Experimental: the agent runs headless (stream-json) with no terminal. */
  chat_mode?: boolean;
  /** Tools a chat-mode agent may use without asking. */
  allowed_tools?: string[];
  handoff: Handoff | null;
  /** Who set the title: the first one, the analysis's feature name, or the user. */
  title_source: "initial" | "spec" | "manual";
  /** The title before the analysis renamed the task; null once edited by hand or restored. */
  previous_title: string | null;
  /** Why the branch could not be renamed, if it could not. */
  branch_error: string | null;
  /** Normal task, parent task or subtask; absent from an older daemon: read with `taskKind`. */
  kind?: TaskKind;
  /** Subtasks only: the key of their parent task. */
  parent_task?: string;
  /** Parent tasks only (computed): how many subtasks are merged. */
  subtask_progress?: SubtaskProgress;
}

export type TaskKind = "normal" | "parent_task" | "subtask";

/** A task's kind; absent (older daemon) reads as "normal". */
export const taskKind = (t: Pick<Task, "kind">): TaskKind => t.kind ?? "normal";

/** A parent task's subtasks merged / counted (`Progress` in the contract; that name is taken below). */
export interface SubtaskProgress { merged: number; counted: number; dropped: number; ready: boolean }

/** One subtask of a parent task (`GET …/subtasks`). */
export interface SubtaskSummary {
  key: string;
  title: string;
  status: TaskStatus;
  archived: boolean;
  dropped: boolean;
  pr: { url: string; state: "open" | "draft" | "merged" | "closed" } | null;
}

export type TaskView = "chat" | "terminal";

/** One line of a task's history (`GET …/history`), newest first. */
export interface HistoryEvent {
  id: number;
  at: string;
  kind: string;
  summary: string;
}

/** A page of history; `next` is the `before` of the following page, null at the end. */
export interface HistoryPage {
  events: HistoryEvent[];
  next: number | null;
}

export interface EventRecord {
  at: string;
  event: { type: string; [field: string]: unknown };
}

export type ProjectKind = "parent" | "repo";

export type WorkspaceMode = "checkout" | "worktree";
export type SharedMode = "copy" | "link";

export interface SharedEntry {
  path: string;
  /** null: decided by the kind of entry when it is used. */
  mode: SharedMode | null;
}

/** A project's CI autofix default: never, for autopilot tasks only, or for every task. */
export type CiAutofixMode = "off" | "autopilot" | "always";

export interface ProjectSettings {
  /** null: not chosen, so the checkout. */
  workspace: WorkspaceMode | null;
  /** Branch template (needs {ticket}); null: Delilah proposes a descriptive name. */
  branch: string | null;
  shared: SharedEntry[];
  setup: string | null;
  submodules: { always: string[]; never: string[] };
  /** How a task starts; null or absent: the built-in prompt (single, builtin). */
  workflow?: ProjectWorkflow | null;
  /** Absent (older daemon) reads as "autopilot". */
  ci_autofix?: CiAutofixMode;
  /** How a parent task's PR into the base is merged. Absent (older daemon) reads as "merge". */
  parent_task_merge?: MergeMethod;
  /** Starting texts (at most 20). Absent (older daemon): none. */
  templates?: Template[];
}

/** What a single-session task sends first. */
export type Start =
  | { type: "builtin" }
  | { type: "message"; template: string }
  | { type: "nothing" };

/** A project's start: one session, or plan / implement / review sessions. */
export type ProjectWorkflow =
  | { kind: "single"; start: Start }
  | { kind: "phased"; plan: string; implement: string; review: string };

/** A skill or command Claude Code can run (`GET /projects/{name}/skills`). */
export interface Skill {
  /** What follows the slash; `plugin:skill` for plugin skills. */
  name: string;
  description: string;
  source: "user" | "project" | "plugin";
  plugin?: string;
}

/** Body of a 422 from the settings endpoint: one message per invalid field. */
export interface SettingsError {
  error: string;
  fields: { field: string; code: string; message: string }[];
}

/** The effective settings of a project with nothing configured. */
export const DEFAULT_PROJECT_SETTINGS: ProjectSettings = {
  workspace: null,
  branch: null,
  shared: [],
  setup: null,
  submodules: { always: [], never: [] },
  ci_autofix: "autopilot",
  parent_task_merge: "merge",
};

export interface Project {
  name: string;
  path: string;
  kind: ProjectKind;
  workflow: string;
  /** Effective settings, defaults included. */
  settings: ProjectSettings;
  /** Command that serves a task's workspace as a preview; null or absent: none. */
  preview_command?: string | null;
}

export interface Submodule {
  name: string;
  path: string;
}

export interface UsageWindow {
  used_percentage?: number;
  resets_at?: number;
}

export interface UsageReport {
  at: string;
  task: string;
  rate_limits: Record<string, UsageWindow>;
}

/** One provider's usage on the phone's Más; `windows` is null when nothing was reported. */
export interface AgentUsage {
  agent: string;
  label: string;
  windows: Record<string, UsageWindow> | null;
}

/** `GET /usage`: the old report (absent before the first reading) plus one entry per provider. */
export type UsageAnswer = Partial<UsageReport> & { agents?: AgentUsage[] };

export interface MacState {
  keep_awake: boolean;
  since: string | null;
}

/** A task saved to a project's backlog, not started. */
export interface NewBacklogTask {
  key?: string;
  title: string;
  project: string;
  notes?: string;
  kind?: TaskKind;
  /** Creates a subtask of this parent task. */
  parent_task?: string;
  /** No Jira ticket: Delilah names it LIBRE-n. */
  free?: boolean;
  /** Where it will work once started: the project's checkout or a worktree. */
  in_checkout?: boolean;
  saving_mode?: boolean;
  /** Absent or null: follow Settings. */
  model?: AgentModel | null;
  /** Implies saving mode. */
  autopilot?: boolean;
  /** Absent: the project's default. */
  ci_autofix?: boolean;
  view?: TaskView;
  /** Experimental chat mode: no terminal. */
  chat_mode?: boolean;
  /** How it starts: `project` (default), `prompt` (with `prompt`, stored as its start message) or `none`. */
  workflow?: string;
  prompt?: string;
  /** The branch it will start from, one of `api.branches`; absent: the project's default. */
  base_branch?: string;
}

/** What can change in a backlog task before it starts. */
export interface BacklogChange {
  title?: string;
  /** An empty string clears them. */
  notes?: string;
  project?: string;
  in_checkout?: boolean;
  saving_mode?: boolean;
  /** Absent: unchanged; null: back to following Settings. */
  model?: AgentModel | null;
  /** Implies saving mode. */
  autopilot?: boolean;
  /** Absent: the project's default. */
  ci_autofix?: boolean;
  view?: TaskView;
  /** `project`, `prompt` (with `start_message`) or `none`. */
  workflow?: string;
  /** A blank one clears it (`null` would mean "no change"). */
  start_message?: string;
}

export interface RunRequest {
  key: string;
  title: string;
  project: string;
  submodules: string[];
  workflow?: string;
  prompt?: string;
  /** No Jira ticket: Delilah names it LIBRE-n. */
  free?: boolean;
  /** Work in the project's own checkout instead of a worktree. */
  in_checkout?: boolean;
  /** Saving mode; absent: the `saving-mode` preference (kept for backlog tasks). */
  saving_mode?: boolean;
  /** Absent: a backlog task keeps its own; null: follow Settings; a value sets it. */
  model?: AgentModel | null;
  /** Implies saving mode. */
  autopilot?: boolean;
  /** Absent: the project's default. */
  ci_autofix?: boolean;
  view?: TaskView;
  /** Experimental chat mode: no terminal. */
  chat_mode?: boolean;
  /** What the agent gets with the task; for a backlog task, "" clears its notes. */
  notes?: string;
  /** A project's Claude session to carry on as the task's primary one. */
  from_session?: string;
  /** Full branch name (`feature/...`); empty or absent lets the daemon choose. */
  branch?: string;
  /** The branch it starts from, one of `api.branches`; absent: the project's default. */
  base_branch?: string;
  /** The agent (`api.agents`); absent: Claude. */
  agent?: string;
}

/** Where a task of a project can start from (`GET /projects/{name}/branches`). */
export interface BranchList {
  default: string;
  branches: string[];
}

/** An agent a task can run on (`GET /agents`). */
export interface AgentProvider {
  id: string;
  name: string;
}

/** A saved starting text of a project, shown as a chip on the phone. */
export interface Template {
  name: string;
  text: string;
}

export interface BranchProposal {
  branch: string | null;
  source: "claude" | "title" | "key";
}

export type JiraMode = "sample" | "cloud" | "data-center";

export interface JiraSettings {
  mode: JiraMode;
  site: string | null;
  email: string | null;
  jql: string;
}

/** The daemon's JQL when the connection saves none. */
export const DEFAULT_JQL = "assignee = currentUser() AND resolution = Unresolved ORDER BY updated DESC";

/** Whose tickets: assigned to me, reported by me, or the connection's saved JQL. */
export type JiraWho = "assigned" | "reported" | "query";
export type JiraProgress = "open" | "done";
export type JiraSprintFilter = "all" | "current";

export interface JiraEpic {
  key: string;
  summary: string | null;
}

/** The story or task a sub-task hangs from. */
export interface JiraParent {
  key: string;
  summary: string | null;
}

export interface JiraSprint {
  name: string;
  /** "active", "future" or "closed". */
  state: string;
}

export interface JiraIssue {
  key: string;
  summary: string;
  issue_type: string;
  priority: string | null;
  status: string;
  /** Jira's bucket for the status: "new", "indeterminate" or "done". */
  status_category: string;
  assignee: string | null;
  reporter: string | null;
  epic: JiraEpic | null;
  subtask: boolean;
  /** The story or task above a sub-task. */
  parent: JiraParent | null;
  sprint: JiraSprint | null;
  components: string[];
  description: string;
  url: string | null;
  /** Status of the Delilah task for this ticket, if any. */
  task_status?: string | null;
  /** Children count; null for a sub-task itself. */
  subtask_count?: number | null;
  subtasks_done?: number | null;
}

/** A task as the import preview sees it (`GET /jira/issues/{key}/import`). */
export interface JiraImportTask {
  key: string;
  kind: TaskKind;
  status: TaskStatus;
  parent_task: string | null;
  archived: boolean;
}

export interface JiraImportRow {
  key: string;
  title: string;
  status: string;
  status_category: string;
  assignee: string | null;
  mine: boolean;
  task: JiraImportTask | null;
  action: "create" | "attach" | "linked" | "conflict";
  /** Only on conflict rows; omitted otherwise. */
  reason?: string | null;
  /** Left out on purpose earlier. */
  skipped: boolean;
  /** Ticked by default. */
  selected: boolean;
}

export type JiraImportParent =
  | { action: "create" | "convert" | "existing" }
  | { action: "refused"; code: string; message: string };

export type JiraImportPreview =
  | {
      linked: true;
      ticket: { key: string; title: string; status: string; is_subtask: boolean };
      parent: JiraImportParent;
      subtasks: JiraImportRow[];
      gone: { key: string; title: string }[];
    }
  | { linked: false; reason: "not-connected" | "not-found" | "unreachable" };

export interface JiraImportRequest {
  /** Required when the parent task is created; ignored otherwise. */
  project?: string;
  add: string[];
  skip: string[];
  unskip: string[];
}

export interface JiraImportResult {
  parent_task: string;
  created: string[];
  attached: string[];
  left_out: { key: string; reason: string }[];
  skipped: string[];
  unskipped: string[];
}

export interface JiraConnect {
  mode: JiraMode;
  site?: string;
  email?: string;
  token?: string;
  jql?: string;
}

export interface SubmoduleSuggestion {
  path: string;
  reason: string;
}

export type SessionKind = "claude" | "shell" | "setup";
export type SessionState = "starting" | "working" | "waiting" | "paused";

/** A terminal in a task's workspace: its primary Claude, extra Claudes or shells. */
export interface Session {
  id: string;
  task: string;
  kind: SessionKind;
  label: string;
  primary: boolean;
  closed: boolean;
  /** Whether its process is running now. */
  live: boolean;
  /** Claude in plan mode: reads and explains, does not edit. */
  read_only: boolean;
  state: SessionState | null;
  /** An idea conversation (a project session that turns an idea into a task). */
  conversation: boolean;
  /** The saving-mode step it works on, if any. */
  step: Step | null;
  /** The live process's runtime, else the one it would launch with. "stream": chat mode, no terminal. */
  runtime?: "pty" | "stream";
  /** What the next launch uses: `runtime_override`, else the task's chat mode. */
  effective_runtime: "pty" | "stream";
  /** The stored per-session choice; null follows the task. */
  runtime_override: "pty" | "stream" | null;
  last_activity_at: string | null;
  last_message: string | null;
}

export type SpecPhase = "specify" | "plan" | "implement" | "review";

/** What the board shows of a task's SpecKit spec. */
export interface SpecSummary {
  phase: SpecPhase;
  /** The spec folder, relative to the workspace; null until the agent creates it. */
  dir: string | null;
  done: number;
  total: number;
  /** The first item of tasks.md left to do. */
  current: string | null;
}

export interface SpecItem {
  id: string | null;
  text: string;
  done: boolean;
  parallel: boolean;
  story: string | null;
}

export interface SpecProgress extends SpecSummary {
  files: string[];
  groups: { title: string; items: SpecItem[] }[];
}

export type ChangeKind = "added" | "modified" | "deleted" | "renamed" | "untracked";

export interface FileChange {
  path: string;
  old_path: string | null;
  kind: ChangeKind;
  /** Null for binary files. */
  additions: number | null;
  deletions: number | null;
}

/** What the task's branch changed in one repo of its workspace. */
export interface RepoChanges {
  /** Submodule path, or "." for a plain repo. */
  repo: string;
  base: string | null;
  commits: number;
  files: FileChange[];
}

export interface TreeEntry {
  name: string;
  dir: boolean;
}

/** A workspace file as the editor gets it. */
export interface FileContent {
  path: string;
  /** Null for binary files or files too big to edit. */
  text: string | null;
  /** Changes whenever the file does; a save must send the one it started from. */
  version: string;
  size: number;
}

/** The file changed on disk (usually the agent) since the editor loaded it. */
export class ConflictError extends Error {}

export type InboxKind =
  | "permission" | "question" | "error" | "waiting" | "review" | "handoff" | "suggest-review" | "paused" | "failed"
  | "pr-failed" | "pr-review" | "pr-autofix" | "pr-blocked" | "branch" | "autopilot" | "base-stale" | "turn-done" | "pr-opened";


/** One question of Claude's AskUserQuestion, as the agent wrote it. */
export interface AskQuestion {
  question: string;
  header?: string;
  options: { label: string; description?: string; preview?: string }[];
  multiSelect?: boolean;
}

/** One row of a diff, as the daemon sends it (the Changes view's shape). */
export interface DiffRow {
  kind: "add" | "del" | "ctx" | "hunk";
  old: number | null;
  new: number | null;
  text: string;
}

/** A tool call of the agent, with its result once it answered. */
export interface ToolEntry {
  id: string;
  at: string;
  kind: "tool";
  tool: string;
  tool_use_id: string;
  summary: string;
  input: Record<string, unknown>;
  /** null while the tool has not answered. */
  result: string | null;
  is_error: boolean;
  truncated: boolean;
  diff?: DiffRow[];
  path?: string;
  /** The assistant message the call came from. */
  message_id?: string;
}

/** Parsed background-task notification or hand-back, carried by a "background-done" marker. */
export type BackgroundInfo = {
  source: "notification" | "handback";
  task_id?: string;
  kind: "agent" | "command" | "task";
  label?: string;
  status?: string;
  exit_code?: number;
  duration_ms?: number;
  tool_uses?: number;
  tokens?: number;
  report?: string;
  report_truncated?: boolean;
  report_in_handback?: boolean;
};

/** One entry of a conversation. */
export type ConversationEntry =
  | { id: string; at: string; kind: "user"; text: string; state: "queued" | "sent" | "delivered"; from: "view" | "terminal" }
  | { id: string; at: string; kind: "claude"; text: string; message_id?: string }
  | ToolEntry
  | { id: string; at: string; kind: "marker"; marker: "compacted" | "stopped" | "background-done"; detail?: string; background?: BackgroundInfo }
  | QuestionCardEntry
  | PermissionCardEntry;

interface CardBase {
  id: string;
  at: string;
  kind: "card";
  ask: string;
  outcome: "pending" | "answered" | "terminal" | "withdrawn";
  tool_use_id?: string;
}

/** A question with options (or a proposal); the default card when ask_kind is absent. */
export interface QuestionCardEntry extends CardBase {
  ask_kind?: "question";
  questions: AskQuestion[];
  proposal: { title: string; brief: string } | null;
  answer: Record<string, string> | null;
  task: string | null;
  error: string | null;
}

/** A permission ask of the agent; gone from the conversation once answered. */
export interface PermissionCardEntry extends CardBase {
  ask_kind: "permission";
  tool: string;
  summary: string;
  suggestion: unknown;
  /** The exact rule "allow always" would remember; null when there is none. */
  rule: string | null;
  /** How it was answered; null while pending or when it ended without an answer. */
  decision?: PermissionDecision | null;
}

export type PermissionDecision = "allow_once" | "allow_always" | "deny";

/** A permission ask as the inbox carries it. */
export interface PermissionAsk {
  id: string;
  tool: string;
  summary: string;
  suggestion: unknown;
  rule: string | null;
}

/** One step of a turn or sub-agent, as the daemon summarises it. */
export interface ProgressStep {
  tool: string;
  summary: string;
  at: string;
}

/** The turn in progress; times are RFC3339 UTC. */
export interface TurnProgress {
  started_at: string;
  by: "user" | "claude";
  reason: string | null;
  step: string | null;
  last_signal_at: string;
}

/** A command or agent running in the background. */
export interface BackgroundItem {
  task_id: string;
  tool_use_id: string | null;
  kind: "command" | "agent" | "other";
  description: string;
  state: "running" | "completed" | "failed" | "stopped" | "unknown";
  started_at: string | null;
  ended_at: string | null;
}

export interface SubagentProgress {
  tool_use_id: string;
  description: string;
  state: "running" | "completed" | "failed" | "stopped" | "unknown";
  started_at: string;
  ended_at: string | null;
  steps: number;
  recent: ProgressStep[];
}

/** What the agent is doing now; absent for PTY sessions and older daemons. */
export interface Progress {
  turn: TurnProgress | null;
  background: BackgroundItem[];
  subagents: SubagentProgress[];
}

export interface Conversation {
  entries: ConversationEntry[];
  /** Resume point for the next call. */
  cursor: string;
  complete: boolean;
  transcript: "present" | "pending" | "missing";
  activity: string | null;
  progress?: Progress | null;
  needs_terminal: boolean;
  runtime: "pty" | "stream";
}

/** The untruncated input and result of one tool call. */
export interface ToolDetail {
  input: Record<string, unknown>;
  result: string | null;
  is_error: boolean;
  truncated: boolean;
}

/** Something that waits on you, from any task. */
export interface InboxItem {
  /** `<kind>:<task>:<source>:<since ms>`; percent-encode it in a URL (`dismissInbox` does). */
  id: string;
  kind: InboxKind;
  task: string;
  title: string;
  session: { id: string; label: string; primary: boolean; live: boolean } | null;
  text: string | null;
  since: string | null;
  /** When the item lapses by itself (a re-bump of the daemon's own making); absent otherwise. */
  expires_at?: string;
  /** A question with options, answered from Delilah. */
  ask?: { id: string; questions: AskQuestion[]; proposal?: { title: string; brief: string } | null };
  /** The PR notice behind a pr-* item. */
  pr?: { notice: number; url: string; repo: string };
  /** The permission asked, for a permission item. */
  permission?: PermissionAsk;
  /** The pr_notices row behind a base-stale item: dismiss it with `dismissNotice`. */
  notice?: number;
  /** The repo, reason and attempts of a pr-autofix item (autofix stopped on a PR). */
  repo?: string;
  /** The PR a pr-autofix item is about. */
  pr_url?: string;
  reason?: "limit" | "no-push" | "no-session";
  attempts?: number;
}

/** Where a session's questions with options sit, next to its terminal. */
export type AskPosition = "top" | "right" | "bottom";
export const ASK_POSITIONS: AskPosition[] = ["top", "right", "bottom"];

/** A saved position, or the default (right) when there is none or it is unknown. */
export function parseAskPosition(v: unknown): AskPosition {
  return ASK_POSITIONS.includes(v as AskPosition) ? (v as AskPosition) : "right";
}

/** The kinds that block an agent until you act: they count in the badge. */
export const BLOCKING: InboxKind[] = ["permission", "question", "error", "waiting", "pr-failed", "pr-review", "pr-autofix", "pr-blocked"];

/** The kinds of the NEEDS_YOU list: BLOCKING plus the ones that still wait for a decision (mirrors needs_you_kinds.json). */
export const NEEDS_YOU: InboxKind[] = [
  ...BLOCKING, "failed", "branch", "base-stale", "suggest-review", "handoff",
];

/** The stale-base warnings of one task, for its screen's banner. */
export const baseStaleNotices = (inbox: InboxItem[], task: string): InboxItem[] =>
  inbox.filter((i) => i.task === task && i.kind === "base-stale");

export interface FolderInspection {
  path: string;
  name: string;
  kind: ProjectKind;
  submodules: number;
}

export interface PrCheck {
  name: string;
  outcome: "pending" | "success" | "failure" | "neutral";
  url: string | null;
  started_at?: string | null;
  finished_at?: string | null;
  /** Whether the check can be re-run from the UI. */
  rerunnable?: boolean;
  /** How long the check ran, as text ("1m 30s"), when known. */
  detail?: string | null;
}
export type MergeMethod = "merge" | "squash" | "rebase";
export interface ReviewComment { author: string; path: string | null; line: number | null; body: string; at: string }
/** A line comment of a review, as sent to the agent (`POST …/review-comments`). */
export interface ReviewDraftComment { file: string; line: number; side: "add" | "del" | "ctx"; text: string }
/** An armed "merge when green"; `dropped` says why it stopped, until the next arm. */
export interface MergeWhenGreen {
  method: MergeMethod;
  armed_at: string;
  state: "waiting" | "merging";
  dropped: { reason: string; at: string } | null;
}
export interface PrSnapshot {
  state: "open" | "merged" | "closed";
  draft: boolean;
  title: string;
  head: string;
  base: string;
  checks: PrCheck[];
  ci: "pending" | "success" | "failure" | "none";
  review_decision: "approved" | "changes-requested" | "review-required" | null;
  comments: number;
  /** The newest 50. */
  review_comments: ReviewComment[];
  /** What the repository allows; [] when unknown. */
  merge_methods: MergeMethod[];
  /** How many checks the PR has, and how many the list shows. */
  checks_total?: number;
  checks_shown?: number;
}
/** Where CI autofix stands on one PR. */
export interface PrAutofix {
  state: "watching" | "fixing" | "stopped";
  attempts: number;
  limit: number;
  sha: string | null;
  sent_at: string | null;
  reason: null | "limit" | "no-push" | "no-session";
}
export interface PullRequest {
  id: number;
  repo: string;
  host: string;
  owner_name: string;
  number: number;
  url: string;
  linked_by: "detected" | "opened" | "pasted" | "agent";
  /** Id of the PR that replaced this closed one; null/absent when none. */
  replaced_by?: number | null;
  head_branch?: string | null;
  /** What CI autofix did on this PR; null/absent when it never acted. */
  autofix?: PrAutofix | null;
  checked_at: string | null;
  error: string | null;
  snapshot: PrSnapshot | null;
  /** The branch the PR targets. */
  base_branch?: string | null;
  /** The branch it should target; differs from `base_branch` when the PR is mis-based. */
  expected_base?: string | null;
  /** What Merge will use. */
  method?: MergeMethod;
  /** The armed merge-when-green; null/absent when never armed. */
  merge_when_green?: MergeWhenGreen | null;
}
export interface TaskPrs { account: string | null; problem: { kind: string; message: string } | null; prs: PullRequest[] }
/** What `Abrir PR` starts from: the branch's last commit as title and body. */
export interface PrProposal { repo: string; title: string; body: string; base: string; needs_push: boolean; repos: string[] }
/** One task's PRs for badges: the worst of each field when it has several. */
export interface PrSummary {
  task: string;
  /** The PR the badge stands for. */
  number: number;
  state: PrSnapshot["state"];
  draft: boolean;
  ci: PrSnapshot["ci"];
  review_decision: PrSnapshot["review_decision"];
  count: number;
}

/** The last run of a task's workspace setup (`GET …/setup`). */
export interface SetupInfo {
  command: string;
  exit_code: number | null;
  started_at: string;
  finished_at: string;
  duration_ms: number;
  cancelled: boolean;
  timed_out: boolean;
  tail: string;
  log_bytes: number;
}

/** How far a task's branch is from its base (`GET …/base-status`). */
export interface BaseStatus {
  /** The ref compared with (`origin/main`); null when none could be resolved. */
  base: string | null;
  /** Commits of the base the branch does not have. */
  behind_by: number;
  /** Parent tasks: commits of the subtasks not yet in the integration branch. */
  subtask_commits?: number;
}
/** What `POST …/update-branch` did: the commits it merged in (0: up to date). */
export interface BranchUpdate { base: string | null; merged: number }

export interface Health { version: string; exe?: string | null; exe_mtime?: number | null; home: string }

/** The `reason` of the 409 for a start in a checkout that has uncommitted changes. */
export const CHECKOUT_DIRTY = "checkout-dirty";

/** Whether a start was refused because the project's checkout has uncommitted changes. */
export function isCheckoutDirty(e: unknown): boolean {
  if (e instanceof ApiError && e.reason) return e.reason === CHECKOUT_DIRTY;
  // An older daemon sends no reason: read the message.
  const message = e instanceof Error ? e.message : "";
  return /uncommitted|must be clean|not clean/i.test(message) || (/checkout/i.test(message) && /(cambios|changes|dirty)/i.test(message));
}

const CLAUDE_ONLY: AgentProvider[] = [{ id: "claude", name: "Claude" }];

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    /** A delete refused because work in the task's worktree would be lost. */
    readonly unpushed = false,
    /** Why a PR can't be opened (`no-commits`, `has-pr`, `no-workspace`). */
    readonly reason?: string,
    /** When a paused task resumes (a 409 that is a pause, not any other conflict). */
    readonly resumeAt?: string,
    /** A 422 from the settings endpoint: one message per invalid field. */
    readonly fields: SettingsError["fields"] = [],
    /** The rest of a 409 refusal's body (`key`, `branch`, `project`, `subtasks`…). */
    readonly detail?: Record<string, unknown>,
  ) {
    super(message);
  }
}

type RequestObserver = (ok: boolean, at: number) => void;
const observers = new Set<RequestObserver>();

/** Watches every request: `ok` is false on a network failure. Returns the unsubscribe. */
export function onRequestResult(cb: RequestObserver): () => void {
  observers.add(cb);
  return () => void observers.delete(cb);
}
const notify = (ok: boolean) => observers.forEach((cb) => cb(ok, Date.now()));

/** Where `request` goes and how it authenticates. The desktop keeps the defaults; the phone UI
 *  sets a same-origin base, the bearer header and what to do on a 401 (see `src/mobile/auth.ts`). */
export interface ApiConfig {
  baseUrl: string;
  authHeaders: () => Record<string, string>;
  onUnauthorized: (() => void) | null;
}
const defaultApiConfig = (): ApiConfig => ({ baseUrl: DAEMON_URL, authHeaders: () => ({}), onUnauthorized: null });
const apiConfig: ApiConfig = defaultApiConfig();

export function configureApi(c: Partial<ApiConfig>) {
  Object.assign(apiConfig, c);
}

/** Back to the desktop defaults (tests). */
export function resetApi() {
  Object.assign(apiConfig, defaultApiConfig());
}

/** The one place that turns an API path into a URL: every call site goes through it. */
const apiUrl = (path: string) => apiConfig.baseUrl + path;

/** `fetch` against the configured base with the auth header; a 401 runs the hook (except the
 *  pairing call, whose 401 is just a wrong code). */
async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const headers = { ...(init?.headers as Record<string, string> | undefined), ...apiConfig.authHeaders() };
  const res = await fetch(apiUrl(path), { ...init, headers: Object.keys(headers).length ? headers : undefined });
  if (res.status === 401 && !path.startsWith("/api/v1/devices/pair")) apiConfig.onUnauthorized?.();
  return res;
}

/** WebSocket URL of an API path: the base's host, or this page's when the base is empty. */
function wsUrl(path: string): string {
  if (apiConfig.baseUrl) return apiConfig.baseUrl.replace(/^http/, "ws") + path;
  return `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}${path}`;
}

/** Subprotocols for a socket: `delilah.v1, <token>` when a bearer token is configured (browsers
 *  can't set headers on a socket); none on the desktop. */
export function wsProtocols(): string[] | undefined {
  const m = /^Bearer (.+)$/.exec(apiConfig.authHeaders().Authorization ?? "");
  return m ? ["delilah.v1", m[1]] : undefined;
}

const openSocket = (path: string) => {
  const protocols = wsProtocols();
  return protocols ? new WebSocket(wsUrl(path), protocols) : new WebSocket(wsUrl(path));
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await apiFetch(path, {
      ...init,
      headers: init?.body ? { "content-type": "application/json" } : undefined,
    });
  } catch {
    notify(false);
    throw new ApiError(t("No se puede conectar con delilahd. ¿Está arrancado?"));
  }
  notify(true);
  const body = await res.text();
  const data = body ? JSON.parse(body) : null;
  if (!res.ok)
    // A refusal is `{error: <reason>, message, ...detail}`; other errors only carry `error`.
    throw new ApiError(
      data?.message ?? data?.error ?? t("delilahd respondió {status}", { status: res.status }),
      res.status, data?.unpushed === true,
      data?.reason ?? (data?.message ? data.error : undefined),
      data?.resume_at, Array.isArray(data?.fields) ? data.fields : [],
      data && typeof data === "object" ? data : undefined,
    );
  return data as T;
}

/** A paired phone (`/api/v1/devices`). `last_seen_at` is null until its first call. */
export interface Device {
  id: string;
  name: string;
  created_at: string;
  last_seen_at: string | null;
  expires_at: string;
}

/** The phone-access switch (`/api/v1/mobile`). */
export interface MobileSettings {
  enabled: boolean;
  tailnet_host: string | null;
  serve_command: string;
  last_remote_at: string | null;
}

/** A one-time pairing offer: the 6-digit `code`, the `qr_url` for the QR, and when both lapse. */
export interface Pairing {
  code: string;
  qr_url: string;
  expires_at: string;
}

/** What may push: the five kinds of event (`PUT /api/v1/push/subscription`). */
export interface PushKinds {
  permission: boolean;
  question: boolean;
  plan: boolean;
  done: boolean;
  failed: boolean;
}

/** A browser's Web Push subscription plus what to push and when not to. */
export interface PushSubscriptionBody {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  kinds: PushKinds;
  /** `HH:MM`; both null: no quiet hours. */
  quiet_from: string | null;
  quiet_to: string | null;
}

/** One task that moved while this phone was away (`GET /api/v1/inbox/digest`). */
export interface DigestItem {
  task: string;
  title: string;
  kind: string;
  outcome: string;
  at: string;
}

export interface Digest {
  since: string;
  items: DigestItem[];
}

const post = <T>(path: string, body: unknown = {}) => request<T>(path, { method: "POST", body: JSON.stringify(body) });

/** Redeems a pairing (`code` typed or `secret` from the QR) for this phone's token. No token yet. */
export interface PairResult {
  device_id: string;
  token: string;
}

/** A WebAuthn ceremony as JSON (`/api/v1/passkey/*`): options out, credential in. Binary fields are base64url. */
export type PasskeyOptions = { publicKey: Record<string, unknown> };
export type PasskeyCredential = Record<string, unknown>;

export const api = {
  pair: (body: { code?: string; secret?: string; name: string; lang: string }) =>
    post<PairResult>("/api/v1/devices/pair", body),
  health: () => request<Health>("/api/v1/health"),
  pushVapid: () => request<{ public_key: string }>("/api/v1/push/vapid"),
  putPushSubscription: (b: PushSubscriptionBody) =>
    request<null>("/api/v1/push/subscription", { method: "PUT", body: JSON.stringify(b) }),
  deletePushSubscription: () => request<null>("/api/v1/push/subscription", { method: "DELETE" }),
  /** 409 when this device has no subscription. */
  pushTest: () => post<null>("/api/v1/push/test"),
  digest: () => request<Digest>("/api/v1/inbox/digest"),
  digestSeen: () => post<null>("/api/v1/inbox/digest/seen"),
  passkeyRegisterStart: () => post<PasskeyOptions>("/api/v1/passkey/register/start"),
  passkeyRegisterFinish: (c: PasskeyCredential) => post<{ ok: boolean }>("/api/v1/passkey/register/finish", c),
  /** 409 when this device has no passkey. */
  passkeyVerifyStart: () => post<PasskeyOptions>("/api/v1/passkey/verify/start"),
  passkeyVerifyFinish: (c: PasskeyCredential) => post<{ ok: boolean }>("/api/v1/passkey/verify/finish", c),
  reopen: (key: string) => post<Task>(`/api/v1/tasks/${key}/reopen`),
  /** Merges a task's PR; `method` omitted: the daemon picks. */
  mergePr: (key: string, id: number, method?: MergeMethod, confirmLiveSubtasks?: boolean) =>
    post<PullRequest>(`/api/v1/tasks/${key}/prs/${id}/merge`, {
      ...(method ? { method } : {}),
      ...(confirmLiveSubtasks ? { confirm_live_subtasks: true } : {}),
    }),
  /** Sends the review's line comments to the task's agent. */
  sendReviewComments: (key: string, comments: ReviewDraftComment[]) =>
    post<null>(`/api/v1/tasks/${key}/review-comments`, { comments }),
  /** Re-runs one failed check of a PR. */
  rerunCheck: (key: string, id: number, name: string) =>
    post<PullRequest>(`/api/v1/tasks/${key}/prs/${id}/checks/rerun`, { name }),
  /** Arms merge-when-green; `method` omitted: the daemon picks. */
  armMergeWhenGreen: (key: string, id: number, method?: MergeMethod) =>
    request<PullRequest>(`/api/v1/tasks/${key}/prs/${id}/merge-when-green`, {
      method: "PUT",
      body: JSON.stringify(method ? { method } : {}),
    }),
  disarmMergeWhenGreen: (key: string, id: number) =>
    request<PullRequest>(`/api/v1/tasks/${key}/prs/${id}/merge-when-green`, { method: "DELETE" }),
  /** A parent task's subtasks; 404 when the task is not a parent task. */
  subtasks: (key: string) => request<SubtaskSummary[]>(`/api/v1/tasks/${key}/subtasks`),
  makeParentTask: (key: string) => post<Task>(`/api/v1/tasks/${key}/make-parent-task`),
  /** Attaches a never-started normal task to a parent task. */
  attach: (key: string, parentTask: string) => post<Task>(`/api/v1/tasks/${key}/attach`, { parent_task: parentTask }),
  /** Detaches a never-started subtask: it becomes a normal backlog task. */
  detach: (key: string) => post<Task>(`/api/v1/tasks/${key}/detach`),
  /** Pushes a parent task's branch again. */
  pushBranch: (key: string) => post<unknown>(`/api/v1/tasks/${key}/push-branch`),
  /** Marks a draft PR ready for review (`gh pr ready`). */
  markReady: (key: string, id: number) => post<PullRequest>(`/api/v1/tasks/${key}/prs/${id}/ready`),
  baseStatus: (key: string) => request<BaseStatus>(`/api/v1/tasks/${key}/base-status`),
  /** Merges the base into the task's branch; 409 with a `reason` (`workspace-dirty`, `update-conflict`…) when refused. */
  updateBranch: (key: string) => post<BranchUpdate>(`/api/v1/tasks/${key}/update-branch`),
  setupInfo: (key: string) => request<SetupInfo>(`/api/v1/tasks/${key}/setup`),
  /** The whole setup log as text/plain, to open in a new tab or window. */
  setupLogUrl: (key: string) => apiUrl(`/api/v1/tasks/${encodeURIComponent(key)}/setup/log`),
  dismissInbox: (id: string) => post<null>(`/api/v1/inbox/${encodeURIComponent(id)}/dismiss`),
  /** Dismisses every non-blocking item; returns their ids (for undo). */
  clearInbox: () => post<{ ids: string[] }>("/api/v1/inbox/clear"),
  restoreInbox: (ids: string[]) => post<null>("/api/v1/inbox/restore", { ids }),
  jiraImportPreview: (key: string) =>
    request<JiraImportPreview>(`/api/v1/jira/issues/${encodeURIComponent(key)}/import`),
  jiraImport: (key: string, req: JiraImportRequest) =>
    post<JiraImportResult>(`/api/v1/jira/issues/${encodeURIComponent(key)}/import`, req),
  jiraSubtasks: (key: string) => request<JiraIssue[]>(`/api/v1/jira/issues/${key}/subtasks`),
  setSessionRuntime: (id: string, mode: "chat" | "terminal") => post<null>(`/api/v1/sessions/${id}/runtime`, { mode }),
  tasks: () => request<Task[]>("/api/v1/tasks"),
  projectSkills: (name: string) =>
    request<Skill[]>(`/api/v1/projects/${encodeURIComponent(name)}/skills`),
  events: (key: string) => request<EventRecord[]>(`/api/v1/tasks/${key}/events`),
  history: (key: string, before?: number, limit = 30) =>
    request<HistoryPage>(
      `/api/v1/tasks/${key}/history?${new URLSearchParams({ limit: String(limit), ...(before === undefined ? {} : { before: String(before) }) })}`,
    ),
  projects: () => request<Project[]>("/api/v1/projects"),
  branches: (project: string) => request<BranchList>(`/api/v1/projects/${encodeURIComponent(project)}/branches`),
  /** The agents a task can run on; a daemon without the route (404) offers Claude only. */
  agents: async (): Promise<AgentProvider[]> => {
    try {
      const data = await request<AgentProvider[] | { agents: AgentProvider[] }>("/api/v1/agents");
      const list = Array.isArray(data) ? data : data?.agents;
      return list?.length ? list : CLAUDE_ONLY;
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return CLAUDE_ONLY;
      throw e;
    }
  },
  /** Stores an image (png, jpeg, heic, webp; up to 10 MB) in the task's workspace; resolves to its path. */
  attachFile: async (key: string, file: Blob): Promise<{ path: string }> => {
    let res: Response;
    try {
      res = await apiFetch(`/api/v1/tasks/${encodeURIComponent(key)}/attachments`, {
        method: "POST",
        body: file,
        headers: { "content-type": file.type || "application/octet-stream" },
      });
    } catch {
      throw new ApiError(t("No se puede conectar con delilahd. ¿Está arrancado?"));
    }
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) throw new ApiError(data?.error ?? t("delilahd respondió {status}", { status: res.status }), res.status);
    return data as { path: string };
  },
  /** `all` includes the `never` submodules (the settings screen edits the rules). */
  submodules: (project: string, opts: { all?: boolean } = {}) =>
    request<Submodule[]>(`/api/v1/projects/${project}/submodules${opts.all ? "?all=true" : ""}`),
  suggestSubmodules: (project: string, t: { key: string; title: string; components: string[]; description?: string }) =>
    post<{ submodules: SubmoduleSuggestion[]; model: string }>(`/api/v1/projects/${project}/suggest-submodules`, t),
  proposeBranch: (
    project: string,
    t: { key?: string; title: string; notes?: string; free: boolean; submodules: string[] },
  ) => post<BranchProposal>(`/api/v1/projects/${project}/branch-name`, t),
  addProject: (p: { path: string; kind: ProjectKind; name?: string }) => post<Project>("/api/v1/projects", p),
  inspectFolder: (path: string) => post<FolderInspection>("/api/v1/projects/inspect", { path }),
  updateProject: (name: string, change: { name?: string; path?: string; kind?: ProjectKind; workflow?: string; preview_command?: string | null }) =>
    request<Project>(`/api/v1/projects/${name}`, { method: "PATCH", body: JSON.stringify(change) }),
  /** Saves the whole settings; a 422 throws an ApiError with `fields`. */
  updateProjectSettings: (name: string, settings: ProjectSettings) =>
    request<Project>(`/api/v1/projects/${name}/settings`, { method: "PUT", body: JSON.stringify(settings) }),
  deleteProject: (name: string) => request<null>(`/api/v1/projects/${name}`, { method: "DELETE" }),
  run: (req: RunRequest) => post<Task>("/api/v1/runs", req),
  createTask: (task: NewBacklogTask) => post<Task>("/api/v1/tasks", task),
  updateTask: (key: string, change: BacklogChange) =>
    request<Task>(`/api/v1/tasks/${key}`, { method: "PATCH", body: JSON.stringify(change) }),
  /** For good: stops its agent and releases its workspace (the branch stays). */
  deleteTask: (key: string, force = false) =>
    request<null>(`/api/v1/tasks/${key}${force ? "?force=true" : ""}`, { method: "DELETE" }),
  resume: (key: string) => post<Task>(`/api/v1/tasks/${key}/resume`),
  setupRetry: (key: string) => post<Task>(`/api/v1/tasks/${key}/setup/retry`),
  setupSkip: (key: string) => post<Task>(`/api/v1/tasks/${key}/setup/skip`),
  setupCancel: (key: string) => post<Task>(`/api/v1/tasks/${key}/setup/cancel`),
  done: (key: string) => post<Task>(`/api/v1/tasks/${key}/done`),
  /** Retries applying the branch derived from the spec; branch_error says if it failed again. */
  retryBranch: (key: string) => post<Task>(`/api/v1/tasks/${key}/branch`),
  archive: (key: string, force = false) => post<Task>(`/api/v1/tasks/${key}/archive${force ? "?force=true" : ""}`),
  /** Moves the task to a phase; only the user can move it back. */
  setPhase: (key: string, phase: SpecPhase) => post<Task>(`/api/v1/tasks/${key}/phase`, { phase }),
  /** The task's preview, or null when it has none. */
  getPreview: (key: string) => request<PreviewView | null>(`/api/v1/tasks/${key}/preview`),
  /** Starts it. 409 `no-preview-command` / `no-workspace` / `running`; 422 when it can't be spawned. */
  startPreview: (key: string) => post<PreviewView>(`/api/v1/tasks/${key}/preview`),
  stopPreview: (key: string) => request<null>(`/api/v1/tasks/${key}/preview`, { method: "DELETE" }),
  setSavingMode: (key: string, on: boolean) => post<Task>(`/api/v1/tasks/${key}/saving-mode`, { on }),
  /** Moves the task between chat mode and terminal; its sessions resume in the new runtime. */
  setRuntime: (key: string, mode: "chat" | "terminal") => post<null>(`/api/v1/tasks/${key}/runtime`, { mode }),
  setAutofix: (key: string, action: "on" | "off" | "retry", repo?: string, pr?: number) =>
    post<Task>(`/api/v1/tasks/${key}/autofix`, {
      action,
      ...(repo === undefined ? {} : { repo }),
      ...(pr === undefined ? {} : { pr }),
    }),
  setAutopilot: (key: string, action: "on" | "off" | "resume") => post<Task>(`/api/v1/tasks/${key}/autopilot`, { action }),
  /** Answers the offer to continue in a fresh session, or retries a failed one. */
  handoff: (key: string, action: "confirm" | "decline" | "retry") => post<Task>(`/api/v1/tasks/${key}/handoff`, { action }),
  dismissReviewHint: (key: string) => post<null>(`/api/v1/tasks/${key}/review-hint/dismiss`),
  // The desktop reads `null` before the first reading; the answer always has `agents`.
  usage: async () => {
    const r = await request<UsageAnswer | null>("/api/v1/usage");
    return r?.rate_limits ? (r as UsageReport) : null;
  },
  /** What the status bar shows: one entry per provider; an older daemon's report becomes Claude's; null before any reading. */
  usageByAgent: async (): Promise<AgentUsage[] | null> => {
    const r = await request<UsageAnswer | null>("/api/v1/usage");
    if (r?.agents?.length) return r.agents;
    return r?.rate_limits ? [{ agent: "claude", label: "Claude", windows: r.rate_limits }] : null;
  },
  usageAgents: async () => (await request<UsageAnswer | null>("/api/v1/usage"))?.agents ?? [],
  mac: () => request<MacState>("/api/v1/mac"),
  setKeepAwake: (on: boolean) => post<MacState>("/api/v1/mac/keep-awake", { on }),
  jira: () => request<{ settings: JiraSettings | null }>("/api/v1/jira"),
  connectJira: (c: JiraConnect) =>
    request<{ account: string; settings: JiraSettings }>("/api/v1/jira", { method: "PUT", body: JSON.stringify(c) }),
  jiraIssues: (who: JiraWho, progress: JiraProgress, sprint: JiraSprintFilter) =>
    request<JiraIssue[]>(`/api/v1/jira/issues?who=${who}&progress=${progress}&sprint=${sprint}`),
  /** Opens a pairing window for one phone (desktop only: a device gets 403). */
  startPairing: () => post<Pairing>("/api/v1/devices/pairing"),
  listDevices: () => request<Device[]>("/api/v1/devices"),
  mobile: () => request<MobileSettings>("/api/v1/mobile"),
  /** 400 when the tailnet name is not a `*.ts.net` host. */
  setMobile: (s: { enabled: boolean; tailnet_host: string }) =>
    request<MobileSettings>("/api/v1/mobile", { method: "PUT", body: JSON.stringify(s) }),
  /** Revokes the device: its next call is a 401. */
  revokeDevice: (id: string) => request<null>(`/api/v1/devices/${encodeURIComponent(id)}`, { method: "DELETE" }),
  sessions: () => request<Session[]>("/api/v1/sessions"),
  preference: <T>(key: string) => request<T | null>(`/api/v1/preferences/${key}`),
  // Rejects (400) a bad key, a value over 64 KiB, and for `agent-permissions` anything
  // but "auto" | "default"; the stored value is kept.
  setPreference: (key: string, value: unknown) =>
    request<unknown>(`/api/v1/preferences/${key}`, { method: "PUT", body: JSON.stringify(value) }),
  /** The model to suggest for a task; 409 when the `model-suggestion` preference is off. */
  suggestModel: (req: { title: string; notes?: string; workflow?: string; key?: string; free?: boolean }) =>
    post<ModelSuggestion>("/api/v1/model-suggestion", req),
  openSession: (task: string, s: { kind: SessionKind; label?: string; prompt?: string }) =>
    post<Session>(`/api/v1/tasks/${task}/sessions`, s),
  closeSession: (id: string) => post<null>(`/api/v1/sessions/${id}/close`),
  reopenSession: (id: string) => post<Session>(`/api/v1/sessions/${id}/reopen`),
  openProjectSession: (project: string, s: { kind: SessionKind; label?: string; prompt?: string; read_only?: boolean; conversation?: boolean }) =>
    post<Session>(`/api/v1/projects/${project}/sessions`, s),
  allowEdits: (id: string) => post<Session>(`/api/v1/sessions/${id}/allow-edits`),
  taskPrs: (key: string) => request<TaskPrs>(`/api/v1/tasks/${key}/prs`),
  prSummaries: () => request<PrSummary[]>("/api/v1/prs"),
  forwardNotice: (id: number) => post<null>(`/api/v1/pr-notices/${id}/forward`),
  dismissNotice: (id: number) => post<null>(`/api/v1/pr-notices/${id}/dismiss`),
  refreshPrs: (key: string) => post<null>(`/api/v1/tasks/${key}/prs/refresh`),
  linkPr: (key: string, url: string) => post<PullRequest>(`/api/v1/tasks/${key}/prs/link`, { url }),
  prProposal: (key: string, repo = ".") =>
    request<PrProposal>(`/api/v1/tasks/${key}/prs/proposal?repo=${encodeURIComponent(repo)}`),
  openPr: (key: string, req: { repo: string; title: string; body: string; draft: boolean; empty_commit?: boolean }) =>
    post<PullRequest>(`/api/v1/tasks/${key}/prs`, req),
  unlinkPr: (key: string, id: number) => request<null>(`/api/v1/tasks/${key}/prs/${id}`, { method: "DELETE" }),
  specs: () => request<Record<string, SpecSummary>>("/api/v1/specs"),
  activity: () =>
    request<ActivityResponse>("/api/v1/activity").then((a) => ({ ...a, tokens: a.tokens ?? {} })),
  activityHistory: (owner: string, after?: number) => {
    const q = new URLSearchParams({ owner });
    if (after !== undefined) q.set("after", String(after));
    return request<HistoryResponse>(`/api/v1/activity/history?${q}`);
  },
  inbox: (includeExpired?: boolean) =>
    request<InboxItem[]>(includeExpired ? "/api/v1/inbox?include_expired=1" : "/api/v1/inbox"),
  reply: (sessionId: string, text: string) => post<null>(`/api/v1/sessions/${sessionId}/reply`, { text }),
  answerAsk: (id: string, answers: Record<string, string>, launch?: "autopilot") =>
    post<{ task: string | null; error?: string }>(`/api/v1/asks/${id}/answer`, launch ? { answers, launch } : { answers }),
  answerPermission: (sessionId: string, ask: string, decision: PermissionDecision, reason?: string) =>
    post<null>(`/api/v1/sessions/${sessionId}/permissions/${encodeURIComponent(ask)}`, reason?.trim() ? { decision, reason: reason.trim() } : { decision }),
  conversation: (id: string, cursor?: string) =>
    request<Conversation>(`/api/v1/sessions/${id}/conversation${cursor ? `?${new URLSearchParams({ cursor })}` : ""}`),
  toolDetail: (id: string, toolUseId: string) =>
    request<ToolDetail>(`/api/v1/sessions/${id}/conversation/tools/${encodeURIComponent(toolUseId)}`),
  sendMessage: (id: string, text: string) => post<ConversationEntry>(`/api/v1/sessions/${id}/messages`, { text }),
  removeMessage: (id: string, entry: string) =>
    request<null>(`/api/v1/sessions/${id}/messages/${entry}`, { method: "DELETE" }),
  stopSession: (id: string) => post<null>(`/api/v1/sessions/${id}/stop`),
  /** Stops the turn of every working Claude session; `stopped` is how many it stopped. */
  stopAll: () => post<{ stopped: number }>("/api/v1/sessions/stop-all"),
  releaseAsk: (id: string) => post<null>(`/api/v1/asks/${id}/release`),
  changes: (key: string) => request<RepoChanges[]>(`/api/v1/tasks/${key}/changes`),
  files: (key: string) => request<string[]>(`/api/v1/tasks/${key}/files`),
  tree: (key: string, path: string) => request<TreeEntry[]>(`/api/v1/tasks/${key}/tree?${new URLSearchParams({ path })}`),
  file: (key: string, path: string) => request<FileContent>(`/api/v1/tasks/${key}/file?${new URLSearchParams({ path })}`),
  saveFile: async (key: string, path: string, text: string, version: string) => {
    const res = await apiFetch(`/api/v1/tasks/${key}/file?${new URLSearchParams({ path })}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, version }),
    });
    const data = await res.json().catch(() => null);
    if (res.status === 409) throw new ConflictError(data?.error ?? t("El archivo ha cambiado en disco"));
    if (!res.ok) throw new ApiError(data?.error ?? t("delilahd respondió {status}", { status: res.status }));
    return data as FileContent;
  },
  /** A workspace image for a Markdown preview, as a `data:` URL (the only kind the CSP
   *  lets an `<img>` load from the app, besides `https:`). */
  image: async (key: string, path: string): Promise<string> => {
    const res = await apiFetch(`/api/v1/tasks/${key}/image?${new URLSearchParams({ path })}`);
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      throw new ApiError(data?.error ?? t("delilahd respondió {status}", { status: res.status }));
    }
    const blob = await res.blob();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  },
  diff: async (key: string, repo: string, path: string) => {
    const q = new URLSearchParams({ repo, path });
    const res = await apiFetch(`/api/v1/tasks/${key}/changes/diff?${q}`);
    if (!res.ok) throw new ApiError(t("No se pudo leer el diff de {path}", { path }));
    return res.text();
  },
  spec: (key: string) => request<SpecProgress | null>(`/api/v1/tasks/${key}/spec`),
  specFile: async (key: string, name: string) => {
    const res = await apiFetch(`/api/v1/tasks/${key}/spec/files/${encodeURIComponent(name)}`);
    if (!res.ok) throw new ApiError(t("No se pudo leer {name}", { name }));
    return res.text();
  },
};

export const terminalUrl = (sessionId: string) => wsUrl(`/api/v1/sessions/${sessionId}/terminal`);

/** What the "Revisar cambios" session is asked first. */
export const reviewPrompt = () =>
  t(
    "Revisa los cambios de este workspace respecto a la rama de la que salió (git diff y git log). Dime qué está bien, qué cambiarías y si falta algún test. No modifiques nada todavía.",
  );

// Statuses whose agent may still have a live terminal.
export const isActive = (s: TaskStatus) =>
  s.type === "running" || s.type === "waiting-for-user" || s.type === "paused-by-limit" || s.type === "preparing-workspace";

export const statusLabel = (s: TaskStatus): string => {
  switch (s.type) {
    case "queued":
      return t("Backlog");
    case "preparing-workspace":
      return t("Preparando");
    case "running":
      return t("En ejecución");
    case "waiting-for-user":
      return t("Te espera");
    case "paused-by-limit":
      return t("Pausada hasta las {time}", { time: hhmm(s.resume_at) });
    case "done":
      return t("Hecha");
    case "failed":
      return t("Fallida");
    case "setup-failed":
      return t("Setup fallido");
  }
};

export const hhmm = (iso: string) => new Date(iso).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });

/** The live text of a chat-mode session: deltas of the message being written, then `done`. */
export const liveSocket = (sessionId: string) => openSocket(`/api/v1/sessions/${sessionId}/live`);

export type ActionKind = "edit" | "read" | "run" | "delegate" | "other";

/** What a session is doing right now (a tool call in flight). */
export interface Action {
  id: string;
  kind: ActionKind;
  tool: string;
  target: string | null;
  background: boolean;
  /** RFC 3339. */
  since: string;
}

/** A helper (sub-agent) of a session; `role` may be empty. */
export interface Helper {
  id: string;
  role: string;
  action: Action | null;
  since: string;
}

export interface Activity {
  action: Action | null;
  helpers: Helper[];
}

/** Who ran a tool or is a helper: the helper's id and role. */
export interface AgentRef {
  id: string;
  role: string;
}

export interface TokenUsage {
  total: number;
  input: number;
  output: number;
  cache_write: number;
  cache_read: number;
}

/** `tokens` is absent from an older daemon; `api.activity()` defaults it to `{}`. */
export interface ActivityResponse {
  sessions: Record<string, Activity>;
  tokens: Record<string, TokenUsage>;
}

export type HistoryEntry = { seq: number; at: string } & (
  | { type: "tool_started"; agent: AgentRef | null; action: Action }
  | { type: "tool_ended"; agent: AgentRef | null; id: string; failed: boolean }
  | { type: "helper_started"; agent: AgentRef }
  | { type: "helper_ended"; id: string }
  | { type: "turn_over" }
);

export interface HistoryResponse {
  started_at: string;
  sessions: { session: string; live: boolean; dropped: boolean; entries: HistoryEntry[] }[];
}

/** The project an idea conversation's task key (`@name`) belongs to; null for any other key. */
export const projectOfKey = (key?: string | null): string | null => (key?.startsWith("@") ? key.slice(1) : null);
