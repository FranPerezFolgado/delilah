//! An idea conversation's history: what you said, what Claude answered, the cards it
//! asked, what it is doing now, and the messages waiting for its turn to end. Kept
//! from the session's own hooks and from the view's requests.

use axum::Json;
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;

use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncSeekExt};

use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use chrono::{DateTime, Utc};
use delilah_agents::claude::Signal;
use delilah_agents::transcript::{self, Entry as TEntry};
use serde::Deserialize;
use serde_json::{Value, json};

use crate::api::ApiError;
use crate::events::Topic;
use crate::idea::{CardOutcome, card_outcome};
use crate::sessions::{Live, LiveState};
use crate::state::AppState;
use crate::store_sessions::{EntryKind, SessionKind, SessionRecord};

/// Longest message taken from the view (and longest first prompt), in characters.
pub(crate) const MAX_MESSAGE_CHARS: usize = 16_000;
/// Most messages, and characters in all, a session keeps queued.
const MAX_QUEUED: usize = 20;
const MAX_QUEUED_CHARS: usize = 64_000;

/// The session the composer writes to, or the 404 / 409 of the contract: any open
/// Claude session, not a shell.
async fn ensure_conversation(app: &AppState, id: &str) -> Result<(), ApiError> {
    let record = readable(app, id).await?;
    if record.closed {
        return Err(ApiError::conflict("the session is closed"));
    }
    Ok(())
}

/// Most transcript entries one call returns; `complete: false` tells there are more.
const PAGE: usize = 500;

/// The session's record, or the 404 / 409 of the contract: a conversation can be read
/// from any Claude session, not from a shell.
async fn readable(app: &AppState, id: &str) -> Result<SessionRecord, ApiError> {
    let record = app
        .store
        .session(id)
        .await?
        .ok_or_else(|| ApiError::not_found(format!("no session {id}")))?;
    if record.kind == SessionKind::Shell {
        return Err(ApiError::conflict("a shell session has no conversation"));
    }
    Ok(record)
}

/// Where the session's transcript is meant to be: the path its hooks reported, else the
/// one Claude derives from the workspace and the session id (kept on the live session so
/// it is derived once). Not checked: see [`resolve_transcript`].
pub(crate) async fn candidate_transcript(
    app: &AppState,
    task: &str,
    id: &str,
    live: Option<&Live>,
) -> Option<PathBuf> {
    if let Some(path) = live.and_then(Live::transcript) {
        return Some(path);
    }
    let ws = crate::owners::workspace(app, task).await.ok()?;
    let path = transcript::transcript_path(&ws.path, id)?;
    if let Some(live) = live {
        live.set_transcript(path.clone());
    }
    Some(path)
}

/// The session's transcript, resolved and checked against Claude's projects folder at
/// every read, so a link or file swapped after the hook is refused.
pub(crate) async fn resolve_transcript(
    app: &AppState,
    task: &str,
    id: &str,
    live: Option<&Live>,
) -> Option<PathBuf> {
    let path = candidate_transcript(app, task, id, live).await?;
    transcript::within(&app.config.claude_projects, &path)
}

async fn transcript_file(
    app: &AppState,
    record: &SessionRecord,
    live: Option<&Live>,
) -> Option<PathBuf> {
    resolve_transcript(app, &record.task, &record.id, live).await
}

/// Largest transcript read at all (a bigger one is reported as missing).
const MAX_FILE: u64 = 256 * 1024 * 1024;
/// Most bytes one page reads past its cursor.
const WINDOW: u64 = 8 * 1024 * 1024;
/// Most bytes of a tool call's input or result in the detail response.
const MAX_DETAIL: usize = 1_000_000;

/// The transcript opened, only when it is a regular file of a readable size.
async fn open_transcript(path: &std::path::Path) -> Option<(tokio::fs::File, u64)> {
    // Checked before opening: opening a FIFO would block.
    let ok = |m: &std::fs::Metadata| m.is_file() && m.len() <= MAX_FILE;
    if !tokio::fs::metadata(path).await.ok().is_some_and(|m| ok(&m)) {
        return None;
    }
    let file = tokio::fs::File::open(path).await.ok()?;
    let meta = file.metadata().await.ok()?;
    ok(&meta).then_some((file, meta.len()))
}

/// Up to `WINDOW` bytes from `from` on.
async fn read_window(file: &mut tokio::fs::File, from: u64) -> std::io::Result<Vec<u8>> {
    file.seek(std::io::SeekFrom::Start(from)).await?;
    let mut bytes = Vec::new();
    file.take(WINDOW).read_to_end(&mut bytes).await?;
    Ok(bytes)
}

/// Longest transcript line read whole; a longer one is skipped.
const MAX_LINE: usize = 8 * 1024 * 1024;

/// Reads the next line into `line` (newline included). `None` at the end of the input;
/// `Some(false)` when the line was longer than `MAX_LINE` and was discarded up to its
/// newline (never held in memory); `Some(true)` otherwise.
async fn read_line_capped<R: tokio::io::AsyncBufRead + Unpin>(
    reader: &mut R,
    line: &mut Vec<u8>,
) -> std::io::Result<Option<bool>> {
    line.clear();
    let (mut skipping, mut any) = (false, false);
    loop {
        let chunk = reader.fill_buf().await?;
        if chunk.is_empty() {
            return Ok(any.then_some(!skipping));
        }
        any = true;
        let (take, done) = match chunk.iter().position(|b| *b == b'\n') {
            Some(i) => (i + 1, true),
            None => (chunk.len(), false),
        };
        if !skipping {
            if line.len() + take > MAX_LINE {
                skipping = true;
                line.clear();
            } else {
                line.extend_from_slice(&chunk[..take]);
            }
        }
        reader.consume(take);
        if done {
            return Ok(Some(!skipping));
        }
    }
}

/// The lines among the first `upto` bytes that mention any of `ids`, newline included;
/// the rest of the file is never held in memory, and a line over `MAX_LINE` is skipped.
async fn lines_mentioning(
    file: tokio::fs::File,
    upto: u64,
    ids: &[&str],
) -> std::io::Result<Vec<u8>> {
    let mut reader = tokio::io::BufReader::new(file.take(upto));
    let (mut out, mut line) = (Vec::new(), Vec::new());
    loop {
        match read_line_capped(&mut reader, &mut line).await? {
            None => return Ok(out),
            Some(false) => continue,
            Some(true) => {}
        }
        if ids.iter().any(|id| transcript::line_mentions(&line, id)) {
            out.extend_from_slice(&line);
            if !line.ends_with(b"\n") {
                out.push(b'\n');
            }
        }
    }
}

/// Cards whose tool call was not found in the transcript, with the transcript's size at
/// that scan: such a card is looked for again only once the transcript has grown, so a
/// card whose call never appears does not rescan the file on every poll. In memory only.
static NOT_FOUND: std::sync::LazyLock<std::sync::Mutex<HashMap<(String, String), u64>>> =
    std::sync::LazyLock::new(Default::default);
const MAX_NOT_FOUND: usize = 10_000;

#[derive(Debug, Deserialize)]
pub struct ConversationQuery {
    cursor: Option<String>,
}

fn at_of(entry: &Value) -> DateTime<Utc> {
    entry["at"]
        .as_str()
        .and_then(|at| DateTime::parse_from_rfc3339(at).ok())
        .map_or(DateTime::<Utc>::MIN_UTC, |at| at.with_timezone(&Utc))
}

/// `GET /api/v1/sessions/{id}/conversation`: the transcript's entries (after `cursor`,
/// at most one page) merged by time with the entries the daemon stores (cards, messages
/// from the view), which are always all returned.
///
/// A tool result that comes after the cursor while its tool call came before it is
/// returned as an update: the tool entry again, with its result and the same id.
pub async fn get(
    State(app): State<AppState>,
    Path(id): Path<String>,
    Query(q): Query<ConversationQuery>,
) -> Result<Json<Value>, ApiError> {
    let record = readable(&app, &id).await?;
    let offset = match &q.cursor {
        Some(c) => Some(
            c.parse::<u64>()
                .map_err(|_| ApiError::bad_request("the cursor is not a byte offset"))?,
        ),
        None => None,
    };
    let live = app.sessions.get(&id);
    let mut entries: Vec<Value> = Vec::new();
    let path = transcript_file(&app, &record, live.as_ref()).await;
    let opened = match &path {
        Some(path) => open_transcript(path).await,
        None => None,
    };
    let (cursor, complete, state) = match opened {
        Some((mut file, len)) => {
            let from = offset.unwrap_or(0).min(len);
            match read_window(&mut file, from).await {
                Ok(window) => {
                    let page = transcript::parse_page(&window, 0, PAGE);
                    let mut next = usize::try_from(page.next_offset).unwrap_or(usize::MAX);
                    let more_file = from + (window.len() as u64) < len;
                    // A line longer than the window cannot be read whole: skip past it.
                    if next == 0 && more_file && !window.contains(&b'\n') {
                        next = window.len();
                    }
                    let complete =
                        !more_file && !window.get(next..).is_some_and(|rest| rest.contains(&b'\n'));
                    if offset.is_some() && !page.orphan_results.is_empty() {
                        let wanted: HashSet<&str> = page
                            .orphan_results
                            .iter()
                            .map(|(id, _, _)| id.as_str())
                            .collect();
                        let ids: Vec<&str> = wanted.iter().copied().collect();
                        // The earlier tool calls, found among the bytes before the cursor,
                        // then the page's own lines so their results fill them in.
                        if let Some((reopened, _)) = open_transcript(path.as_deref().unwrap()).await
                            && let Ok(mut before) = lines_mentioning(reopened, from, &ids).await
                        {
                            before.extend_from_slice(&window[..next.min(window.len())]);
                            entries.extend(
                                transcript::parse(&before, 0)
                                    .entries
                                    .iter()
                                    .filter(|e| {
                                        matches!(e, TEntry::Tool { tool_use_id, .. } if wanted.contains(tool_use_id.as_str()))
                                    })
                                    .filter_map(|e| serde_json::to_value(e).ok()),
                            );
                        }
                    }
                    entries.extend(
                        page.entries
                            .iter()
                            .filter_map(|e| serde_json::to_value(e).ok()),
                    );
                    (from + next as u64, complete, "present")
                }
                Err(_) => (offset.unwrap_or(0), true, missing(live.as_ref())),
            }
        }
        None => (offset.unwrap_or(0), true, missing(live.as_ref())),
    };
    let mut stored = json!(app.store.entries(&id).await?);
    let has_transcript = state == "present";
    // Asks live in memory: a card whose ask is gone cannot be answered any more.
    for entry in stored.as_array_mut().into_iter().flatten() {
        let permission = entry["ask_kind"] == "permission";
        let live_ask = |ask: &str| {
            if permission {
                app.permissions.get(ask).is_some()
            } else {
                app.asks.get(ask).is_some()
            }
        };
        if entry["kind"] == "card"
            && entry["outcome"] == "pending"
            && !entry["ask"].as_str().is_some_and(live_ask)
        {
            entry["outcome"] = json!("withdrawn");
        }
        // Ids are strings in the conversation: the row id.
        entry["id"] = json!(entry["id"].to_string());
    }
    let mut stored: Vec<Value> = stored.as_array().cloned().unwrap_or_default();
    // An Antigravity session has no transcript: its stored tool steps are its tools.
    if record.agent == Some(delilah_core::AgentKind::Antigravity) {
        crate::conversation_stored::shape(&mut stored);
    }
    // The transcript has the same messages as the stored ones: hidden once it is there
    // (an idea keeps none of its own; a message not yet delivered stays in view).
    if has_transcript {
        let idea = record.conversation;
        stored.retain(|e| match e["kind"].as_str() {
            Some("claude") => !idea,
            Some("user") => e["state"] != "delivered",
            _ => true,
        });
    }
    // An AskUserQuestion call of the transcript is shown as its card, in its place: the
    // card takes the call's time on every response, whether the call is on this page or
    // an earlier one, and the call's own entry is dropped.
    let ask_at = |entry: &Value| {
        (entry["kind"] == "tool" && entry["tool"] == "AskUserQuestion")
            .then(|| {
                entry["tool_use_id"]
                    .as_str()
                    .map(|t| (t.to_string(), entry["at"].clone()))
            })
            .flatten()
    };
    let mut ats: HashMap<String, Value> = entries.iter().filter_map(ask_at).collect();
    // A card whose call time was found before carries it (`tool_at`): no scan for it.
    for card in stored.iter().filter(|c| c["kind"] == "card") {
        if let (Some(t), Some(at)) = (card["tool_use_id"].as_str(), card["tool_at"].as_str()) {
            ats.entry(t.to_string()).or_insert_with(|| json!(at));
        }
    }
    let wanted: Vec<String> = stored
        .iter()
        .filter(|c| c["kind"] == "card")
        .filter_map(|c| c["tool_use_id"].as_str())
        .filter(|t| transcript::is_safe_id(t) && !ats.contains_key(*t))
        .map(str::to_string)
        .collect();
    if let (Some(path), false) = (&path, wanted.is_empty())
        && let Some((file, len)) = open_transcript(path).await
    {
        // Ones already looked for in a transcript of this size are not looked for again.
        let wanted: Vec<String> = {
            let seen = NOT_FOUND.lock().unwrap();
            wanted
                .into_iter()
                .filter(|t| seen.get(&(id.clone(), t.clone())).is_none_or(|l| *l < len))
                .collect()
        };
        let ids: Vec<&str> = wanted.iter().map(String::as_str).collect();
        if !ids.is_empty()
            && let Ok(lines) = lines_mentioning(file, len, &ids).await
        {
            let found: HashMap<String, Value> = transcript::parse(&lines, 0)
                .entries
                .iter()
                .filter_map(|e| serde_json::to_value(e).ok())
                .filter_map(|e| ask_at(&e))
                .collect();
            {
                let mut seen = NOT_FOUND.lock().unwrap();
                if seen.len() > MAX_NOT_FOUND {
                    seen.clear();
                }
                for t in wanted.iter().filter(|t| !found.contains_key(*t)) {
                    seen.insert((id.clone(), t.clone()), len);
                }
            }
            for (t, at) in &found {
                remember_tool_at(&app, &id, t, at).await;
            }
            ats.extend(found);
        }
    }
    // On the page, the card stands in the call's place; off it, it takes the call's time.
    let mut placed: HashSet<String> = HashSet::new();
    let mut shown: Vec<Value> = Vec::with_capacity(entries.len());
    for entry in entries {
        let Some((tool_use_id, _)) = ask_at(&entry) else {
            shown.push(entry);
            continue;
        };
        let card = stored
            .iter()
            .position(|c| c["kind"] == "card" && c["tool_use_id"].as_str() == Some(&tool_use_id));
        match card {
            Some(i) => {
                let mut card = stored.remove(i);
                card["at"] = entry["at"].clone();
                placed.insert(tool_use_id);
                shown.push(card);
            }
            // Its card was placed already (the call came twice: as an update and on the page).
            None if placed.contains(&tool_use_id) => {}
            None => shown.push(entry),
        }
    }
    let runtime = crate::session_api::runtime_name(&app, &record, live.as_ref()).await;
    let mut entries = shown;
    for card in &mut stored {
        if card["kind"] == "card"
            && let Some(at) = card["tool_use_id"].as_str().and_then(|t| ats.get(t))
        {
            card["at"] = at.clone();
        }
    }
    entries.extend(stored);
    // Answered, expired and withdrawn permission cards are stored and stay (above); an ask
    // that waits without a stored card (inserted outside `on_request`) shows as pending.
    let stored_asks: HashSet<String> = entries
        .iter()
        .filter(|e| e["ask_kind"] == "permission")
        .filter_map(|e| e["ask"].as_str().map(str::to_string))
        .collect();
    entries.extend(
        app.permissions
            .list()
            .into_iter()
            .filter(|a| a.session == id && !stored_asks.contains(&a.id))
            .map(|a| permission_card(&a)),
    );
    if let Ok(ws) = crate::owners::workspace(&app, &record.task).await {
        for entry in &mut entries {
            relativize_path(entry, &ws.path);
        }
    }
    entries.sort_by_cached_key(at_of);
    Ok(Json(json!({
        "entries": entries,
        "cursor": cursor.to_string(),
        "complete": complete,
        "transcript": state,
        "activity": live.as_ref().and_then(Live::activity),
        // The live progress of a chat-mode session; null for a terminal or closed one.
        "progress": live
            .as_ref()
            .filter(|l| l.runtime.as_stream().is_some())
            .map(|l| l.progress()),
        "needs_terminal": live.as_ref().is_some_and(Live::needs_terminal),
        "runtime": runtime,
    })))
}

/// The card of a waiting permission that has no stored one.
fn permission_card(ask: &crate::permissions::PermissionAsk) -> Value {
    json!({
        "id": format!("perm:{}", ask.id),
        "at": ask.at,
        "kind": "card",
        "ask_kind": "permission",
        "ask": ask.id,
        "tool": ask.tool,
        "summary": ask.summary,
        "suggestion": ask.suggestion,
        "rule": ask.rule,
        "outcome": "pending",
        "decision": null,
    })
}

/// Stores, in the card tied to `tool_use_id`, when its tool call was made.
async fn remember_tool_at(app: &AppState, session: &str, tool_use_id: &str, at: &Value) {
    let Some(at) = at.as_str() else { return };
    let Ok(cards) = app.store.entries(session).await else {
        return;
    };
    for entry in cards.into_iter().filter(|e| {
        e.kind == EntryKind::Card && e.body["tool_use_id"].as_str() == Some(tool_use_id)
    }) {
        let mut body = entry.body;
        body["tool_at"] = json!(at);
        if let Err(e) = app.store.update_entry(entry.id, &body).await {
            tracing::warn!(session, "cannot keep the card's time: {e}");
        }
    }
}

/// A tool entry's `path` made relative to the workspace when it lies inside it (as the
/// workspace is given or in its canonical form: `/tmp` vs `/private/tmp`), so the view
/// can open it; one outside stays absolute.
fn relativize_path(entry: &mut Value, workspace: &std::path::Path) {
    if entry["kind"] != "tool" {
        return;
    }
    let Some(path) = entry["path"].as_str().map(std::path::PathBuf::from) else {
        return;
    };
    if !path.is_absolute() {
        return;
    }
    let canonical = workspace.canonicalize().ok();
    let rel = std::iter::once(workspace)
        .chain(canonical.as_deref())
        .find_map(|root| path.strip_prefix(root).ok())
        .map(std::path::Path::to_path_buf)
        .or_else(|| {
            // The file's own canonical form (it may be reached through a link).
            let real = path.canonicalize().ok()?;
            std::iter::once(workspace)
                .chain(canonical.as_deref())
                .find_map(|root| real.strip_prefix(root).ok())
                .map(std::path::Path::to_path_buf)
        });
    if let Some(rel) = rel.filter(|r| !r.as_os_str().is_empty()) {
        entry["path"] = json!(rel.to_string_lossy());
    }
}

/// A transcript file that is not there: expected until the session's first turn.
fn missing(live: Option<&Live>) -> &'static str {
    if live.is_some_and(|l| l.state() == LiveState::Starting) {
        "pending"
    } else {
        "missing"
    }
}

/// `GET /api/v1/sessions/{id}/conversation/tools/{tool_use_id}`: the whole input and
/// result of one tool call, which entries only carry cut.
pub async fn tool(
    State(app): State<AppState>,
    Path((id, tool_use_id)): Path<(String, String)>,
) -> Result<Json<Value>, ApiError> {
    let record = readable(&app, &id).await?;
    let not_found = || ApiError::not_found(format!("no tool call {tool_use_id}"));
    if !transcript::is_safe_id(&tool_use_id) {
        return Err(not_found());
    }
    let live = app.sessions.get(&id);
    let path = transcript_file(&app, &record, live.as_ref())
        .await
        .ok_or_else(not_found)?;
    let (file, len) = open_transcript(&path).await.ok_or_else(not_found)?;
    // Only the lines that mention the call are parsed.
    let lines = lines_mentioning(file, len, &[tool_use_id.as_str()])
        .await
        .map_err(|_| not_found())?;
    let detail = transcript::tool_detail(&lines, &tool_use_id).ok_or_else(not_found)?;
    let (result, cut_result) = cap_text(detail.result.unwrap_or_default());
    // An input too big for the response is given as its JSON text, cut.
    let (input, cut_input) = match serde_json::to_string(&detail.input) {
        Ok(text) if text.len() > MAX_DETAIL => {
            let (text, _) = cap_text(text);
            (json!(text), true)
        }
        _ => (detail.input, false),
    };
    Ok(Json(json!({
        "input": input,
        "result": result,
        "is_error": detail.is_error,
        "truncated": cut_result || cut_input,
    })))
}

/// `text` cut to `MAX_DETAIL` bytes (at a character boundary), and whether it was.
fn cap_text(mut text: String) -> (String, bool) {
    if text.len() <= MAX_DETAIL {
        return (text, false);
    }
    let mut end = MAX_DETAIL;
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    text.truncate(end);
    (text, true)
}

#[derive(Debug, Deserialize)]
pub struct Message {
    pub text: String,
}

/// `POST /api/v1/sessions/{id}/messages`: typed now when Claude is idle, queued for
/// the end of its turn when it is working.
pub async fn send(
    State(app): State<AppState>,
    Path(id): Path<String>,
    Json(message): Json<Message>,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    ensure_conversation(&app, &id).await?;
    // What reaches the terminal is what is recorded: no control characters in it.
    let text = crate::actions::sanitize_prompt(message.text.trim());
    let text = text.trim();
    if text.is_empty() {
        return Err(ApiError::bad_request("the message is empty"));
    }
    if text.chars().count() > MAX_MESSAGE_CHARS {
        return Err(ApiError::bad_request(format!(
            "the message is longer than {MAX_MESSAGE_CHARS} characters"
        )));
    }
    let live = app
        .sessions
        .get(&id)
        .ok_or_else(|| ApiError::conflict("the session is not running; reopen it to write"))?;
    // Deciding and typing is one step: two sends, or a send and a flush, never interleave
    // in the terminal.
    let _typing = live.typing.lock().await;
    // A pending card holds the turn: what is typed now would land in the PTY under it.
    // Working with only background work running (a stream session, no turn) is idle for
    // this: Claude takes the message now.
    let turn_running = live.state() == LiveState::Working && {
        let progress = live.progress();
        live.runtime.as_stream().is_none() || progress.turn.is_some() || !progress.has_background()
    };
    let queued = turn_running || app.asks.has_session(&id);
    let entry = if queued {
        let waiting = app.store.queued_entries(&id).await?;
        let chars: usize = waiting
            .iter()
            .filter_map(|e| e.body["text"].as_str())
            .map(|t| t.chars().count())
            .sum();
        if waiting.len() >= MAX_QUEUED || chars + text.chars().count() > MAX_QUEUED_CHARS {
            return Err(ApiError::conflict(format!(
                "too many queued messages (at most {MAX_QUEUED}, {MAX_QUEUED_CHARS} characters); wait for the turn to end or remove some"
            )));
        }
        app.store
            .add_entry(
                &id,
                EntryKind::User,
                &json!({ "text": text, "state": "queued", "from": "view" }),
            )
            .await?
    } else {
        // What was queued before an interrupted turn goes first, in the same paste.
        let earlier = app.store.claim_queued(&id).await?;
        let earlier_ids: Vec<i64> = earlier.iter().map(|e| e.id).collect();
        // Recorded before typing: its prompt hook may come back before this returns.
        let entry = match app
            .store
            .add_entry(
                &id,
                EntryKind::User,
                &json!({ "text": text, "state": "sent", "from": "view" }),
            )
            .await
        {
            Ok(entry) => entry,
            Err(e) => {
                let _ = app.store.requeue_entries(&id, &earlier_ids).await;
                return Err(e.into());
            }
        };
        let all = earlier
            .iter()
            .filter_map(|e| e.body["text"].as_str())
            .chain(std::iter::once(text))
            .collect::<Vec<_>>()
            .join("\n\n");
        if let Err(e) = crate::actions::type_prompt(&live, &all).await {
            // Nothing was delivered: the earlier messages wait again, this one is dropped
            // (the view puts its text back in the composer).
            let _ = app.store.requeue_entries(&id, &earlier_ids).await;
            let _ = app.store.discard_sent_entry(&id, entry.id).await;
            app.emit(Topic::Conversations);
            return Err(e);
        }
        let _ = app.store.set_attention(&id, None).await;
        app.emit(Topic::Inbox);
        entry
    };
    if queued && live.state() != LiveState::Working && !app.asks.has_session(&id) {
        // The turn ended between reading the state and recording the entry: its Stop
        // hook has already flushed the queue without this message, so flush again.
        flush_locked(&app, &live).await;
    }
    // A message sent from the view is activity of the session too.
    if let Err(e) = app.store.touch_session(&id, Some(text)).await {
        tracing::warn!(session = %id, "cannot record the session's activity: {e}");
    }
    app.emit(Topic::Sessions);
    app.emit(Topic::Conversations);
    let mut body = json!(entry);
    body["id"] = json!(entry.id.to_string());
    Ok((StatusCode::CREATED, Json(body)))
}

/// `DELETE /api/v1/sessions/{id}/messages/{entry}`: takes back a queued message.
pub async fn remove(
    State(app): State<AppState>,
    Path((id, entry)): Path<(String, String)>,
) -> Result<StatusCode, ApiError> {
    ensure_conversation(&app, &id).await?;
    // Ids are strings: a stored row's number. A transcript entry (`t:…`) is not one.
    let entry: i64 = entry
        .parse()
        .map_err(|_| ApiError::not_found(format!("no message {entry}")))?;
    if !app.store.delete_queued_entry(&id, entry).await? {
        return Err(ApiError::conflict("only a queued message can be removed"));
    }
    app.emit(Topic::Conversations);
    Ok(StatusCode::NO_CONTENT)
}

/// `POST /api/v1/sessions/{id}/stop`: interrupts the current turn and records a
/// "stopped" marker. A terminal fires no hook after an ESC, so the session is put back to
/// waiting here, its pending cards withdrawn; a stream agent answers the interrupt with a
/// `TurnResult` that does the same from [`turn_interrupted`] (setting the state here would
/// race with a message sent before that result arrives). What was queued stays queued: it
/// is typed at the next turn's end. A stream session with no turn but background work (or a
/// held Stop) has no result coming: the state is set here, through [`turn_interrupted`].
///
/// This does not take `live.typing`: Detener must be immediate, not wait behind a send.
/// A stop that lands in the middle of one cannot leave its entries inconsistent: a message
/// is recorded before it is typed, and one whose prompt never reaches the agent stays
/// `sent` until a later prompt hook marks it stale (see `prompt_submitted`); queued ones
/// stay queued, and the stream's writes are serialised by its stdin lock.
pub async fn stop(
    State(app): State<AppState>,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    ensure_conversation(&app, &id).await?;
    let live = app
        .sessions
        .get(&id)
        .ok_or_else(|| ApiError::conflict("the session is not running"))?;
    live.runtime
        .stop()
        .await
        .map_err(|e| ApiError::internal(e.to_string()))?;
    if let Some(stream) = live.runtime.as_stream() {
        // Background work outlives the turn: ask the agent to stop each running item too.
        for b in live
            .progress()
            .background
            .iter()
            .filter(|b| b.state == "running")
        {
            if let Err(e) = stream.stop_task(&b.task_id).await {
                tracing::warn!(session = %id, task = %b.task_id, "cannot stop the task: {e}");
            }
        }
    }
    crate::permissions::release_session(&app, &id).await;
    // The "stopped" marker goes in before anything the held Stop replays below, so the
    // history reads: stopped, then what Claude said.
    if let Err(e) = app
        .store
        .add_entry(&id, EntryKind::Marker, &json!({ "marker": "stopped" }))
        .await
    {
        tracing::warn!(session = %id, "cannot record the stop: {e}");
    }
    // A stream session with only background work (no turn, a Stop held or rows running) gets
    // no `result` from the interrupt, so nothing else would ever interrupt it: do it here. A
    // session between writing a prompt and its init has no turn yet either, but its result
    // is coming: leave it to that.
    let only_background = live.progress().turn.is_none()
        && (live.progress().has_background() || live.has_held_stop());
    if live.runtime.as_stream().is_none() || only_background {
        turn_interrupted(&app, &live).await;
    }
    app.emit(Topic::Conversations);
    Ok(StatusCode::NO_CONTENT)
}

/// The turn was interrupted: the session waits again, nothing is pending on it.
pub(crate) async fn turn_interrupted(app: &AppState, live: &Live) {
    // Rule: a held Stop is never discarded without a successor turn (only a real new turn,
    // a user prompt or an init, drops it: that turn brings its own Stop). Here none follows
    // an interrupt, so it applies as the end of turn it was. The take also cancels its
    // fallback. Claude was asked to stop the rows and answers later: they are marked stopped
    // first, or the replay would be held again behind them.
    let held = live.take_held_stop();
    if held.is_some() {
        let running: Vec<String> = live
            .progress()
            .background
            .iter()
            .filter(|b| b.state == "running")
            .map(|b| b.task_id.clone())
            .collect();
        live.update_progress(|p| {
            let mut changed = false;
            for task_id in &running {
                let ended = delilah_agents::stream::StreamEvent::Task(
                    delilah_agents::stream::TaskEvent::Ended {
                        task_id: task_id.clone(),
                        status: delilah_agents::stream::TaskStatus::Stopped,
                        summary: None,
                    },
                );
                changed |= crate::progress::apply(p, &ended, Utc::now());
            }
            changed
        });
    }
    live.set_state(LiveState::Waiting);
    live.reset_turn_state();
    for ask in app.asks.release_session(&live.id) {
        card_outcome(app, &live.id, &ask, CardOutcome::Withdrawn).await;
    }
    let _ = app.store.set_attention(&live.id, None).await;
    app.emit(Topic::Inbox);
    // After the clears above: the replay sets the attention the end of turn asks for.
    crate::stream_events::replay_held_stop(app, &live.task, &live.id, held).await;
}

/// Types every queued message at once, joined by a blank line, and marks them sent.
/// The store hands each queued message to one caller only, so two flushes (the Stop
/// hook and a message's own re-flush) never type the same one twice.
pub async fn flush_queue(app: &AppState, live: &Live) {
    let _typing = live.typing.lock().await;
    flush_locked(app, live).await;
}

/// `flush_queue` for a caller that holds the session's typing lock.
async fn flush_locked(app: &AppState, live: &Live) {
    // Marked sent as they are claimed: the prompt hook that follows must find them so.
    let claimed = match app.store.claim_queued(&live.id).await {
        Ok(c) if !c.is_empty() => c,
        Ok(_) => return,
        Err(e) => {
            tracing::warn!(session = %live.id, "cannot read the queue: {e}");
            return;
        }
    };
    let text = claimed
        .iter()
        .filter_map(|e| e.body["text"].as_str())
        .collect::<Vec<_>>()
        .join("\n\n");
    if let Err(e) = crate::actions::type_prompt(live, &text).await {
        tracing::warn!(session = %live.id, "cannot type the queue: {}", e.message());
        let ids: Vec<i64> = claimed.iter().map(|e| e.id).collect();
        let _ = app.store.requeue_entries(&live.id, &ids).await;
    }
    app.emit(Topic::Conversations);
}

/// What the hook shows of a tool, for "what Claude is doing".
fn activity_of(hook: &Value) -> Option<String> {
    delilah_agents::transcript::tool_step_summary(hook["tool_name"].as_str()?, &hook["tool_input"])
}

/// Records what a Claude session's hook says: the prompts typed in its
/// terminal, Claude's closing message of each turn, its activity, and whether it
/// waits on the terminal.
pub async fn on_hook(
    app: &AppState,
    session: &str,
    live: Option<&Live>,
    signal: Signal,
    hook: &Value,
) {
    // An idea keeps its whole history; a task's is in its transcript, so only what the
    // view sent is tracked.
    let idea = crate::idea::is_idea(app, session).await;
    // The live state emits by itself when it changes; entries recorded emit here.
    match signal {
        Signal::PromptSubmitted => {
            // Not the user's text: a turn Claude started itself, or a task notification
            // (the transcript shows it as a background-done marker).
            if let Some(text) = hook["prompt"]
                .as_str()
                .map(str::trim)
                .filter(|t| !t.is_empty() && !crate::hooks::agent_prompt(hook))
            {
                if let Err(e) = prompt_submitted(app, session, text, idea).await {
                    tracing::warn!(session, "cannot record the prompt: {e}");
                }
                app.emit(Topic::Conversations);
            }
            if let Some(live) = live {
                live.reset_turn_state();
            }
        }
        Signal::Working => {
            if let Some(live) = live {
                let activity = activity_of(hook);
                live.update_convo(|c| {
                    c.activity = activity;
                    c.needs_terminal = false;
                });
            }
        }
        Signal::NeedsUser => {
            if matches!(
                hook["notification_type"].as_str(),
                Some("permission_prompt" | "elicitation_dialog")
            ) && let Some(live) = live
            {
                live.update_convo(|c| c.needs_terminal = true);
            }
        }
        Signal::TurnEnded | Signal::TurnFailed | Signal::SessionEnded => {
            if let Some(live) = live {
                live.reset_turn_state();
            }
            if signal == Signal::TurnEnded {
                if idea
                    && let Some(text) = hook["last_assistant_message"]
                        .as_str()
                        .map(str::trim)
                        .filter(|t| !t.is_empty())
                {
                    let body = json!({ "text": text });
                    if let Err(e) = app.store.add_entry(session, EntryKind::Claude, &body).await {
                        tracing::warn!(session, "cannot record Claude's message: {e}");
                    }
                    app.emit(Topic::Conversations);
                }
                if let Some(live) = live {
                    flush_queue(app, live).await;
                }
            }
        }
        // PreToolUse is not a state change, but it names the tool that is about to run.
        Signal::Other if hook["hook_event_name"] == "PreToolUse" => {
            if let Some(live) = live {
                let activity = activity_of(hook);
                live.update_convo(|c| c.activity = activity);
            }
        }
        Signal::SessionStarted | Signal::Other => {}
    }
}

/// A prompt reached Claude: if it is what the view sent (alone or the queue joined),
/// those entries are delivered; otherwise it was typed in the terminal.
async fn prompt_submitted(
    app: &AppState,
    session: &str,
    text: &str,
    record_terminal: bool,
) -> Result<(), crate::store::StoreError> {
    let sent: Vec<_> = app
        .store
        .entries(session)
        .await?
        .into_iter()
        .filter(|e| e.kind == EntryKind::User && e.body["state"] == "sent")
        .collect();
    let joined = |run: &[crate::store_sessions::Entry]| {
        run.iter()
            .map(|e| e.body["text"].as_str().unwrap_or_default())
            .collect::<Vec<_>>()
            .join("\n\n")
    };
    // A contiguous run of sent entries, the one ending newest first. A sent entry
    // that never showed in a prompt hook must not hide every later prompt.
    for end in (1..=sent.len()).rev() {
        for start in 0..end {
            if joined(&sent[start..end]).trim() != text {
                continue;
            }
            // What was sent before the match and never showed up is stale.
            for entry in &sent[..end] {
                let mut body = entry.body.clone();
                body["state"] = json!("delivered");
                app.store.update_entry(entry.id, &body).await?;
            }
            return Ok(());
        }
    }
    if record_terminal {
        app.store
            .add_entry(
                session,
                EntryKind::User,
                &json!({ "text": text, "state": "delivered", "from": "terminal" }),
            )
            .await?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;
    use std::time::Duration;

    use axum::body::Body;
    use axum::http::Request;
    use portable_pty::CommandBuilder;
    use tower::ServiceExt;

    use super::*;
    use crate::config::Config;
    use crate::idea::Card;
    use crate::store::Store;
    use crate::store_sessions::{SessionKind, SessionRecord};

    #[tokio::test]
    async fn a_waiting_permission_is_a_card_until_it_is_answered() {
        let f = Fixture::new().await;
        let ask = f.permission_ask().await;
        let entries = f.entries().await;
        let card = entries
            .iter()
            .find(|e| e["ask_kind"] == "permission")
            .expect("a permission card");
        assert_eq!(card["id"], "perm:ask-1");
        assert_eq!(card["kind"], "card");
        assert_eq!(card["ask"], "ask-1");
        assert_eq!(card["tool"], "Bash");
        assert_eq!(card["summary"], "npm test");
        assert_eq!(card["rule"], "Bash(npm test)");
        assert_eq!(card["suggestion"], json!([{ "type": "setMode" }]));
        assert_eq!(card["outcome"], "pending");
        assert!(card["at"].as_str().is_some());
        f.app.permissions.take(&ask).unwrap();
        assert!(
            f.entries()
                .await
                .iter()
                .all(|e| e["ask_kind"] != "permission")
        );
    }

    /// A stored permission card of `conv`, ended by `end`.
    async fn ended_permission_card(f: &Fixture, outcome: &str, decision: Option<&str>) {
        let id = f.permission_ask().await;
        let ask = f.app.permissions.take(&id).unwrap();
        crate::permissions::record_card(&f.app, &ask).await;
        crate::permissions::update_card(&f.app, &ask, outcome, decision).await;
    }

    #[tokio::test]
    async fn an_answered_permission_card_stays_with_its_decision() {
        let f = Fixture::new().await;
        ended_permission_card(&f, "answered", Some("allow_once")).await;
        let entries = f.entries().await;
        let card = entries
            .iter()
            .find(|e| e["ask_kind"] == "permission")
            .expect("the card stays");
        assert_eq!(card["kind"], "card");
        assert_eq!(card["outcome"], "answered");
        assert_eq!(card["decision"], "allow_once");
        assert_eq!(card["tool"], "Bash");
        assert_eq!(card["summary"], "npm test");
        assert_eq!(card["rule"], "Bash(npm test)");
    }

    #[tokio::test]
    async fn an_expired_card_stays_as_terminal() {
        let f = Fixture::new().await;
        ended_permission_card(&f, "terminal", None).await;
        let entries = f.entries().await;
        let cards: Vec<_> = entries
            .iter()
            .filter(|e| e["ask_kind"] == "permission")
            .collect();
        assert_eq!(cards.len(), 1);
        assert_eq!(cards[0]["outcome"], "terminal");
        assert_eq!(cards[0]["decision"], Value::Null);
    }

    #[tokio::test]
    async fn a_stored_pending_permission_card_whose_ask_is_gone_reads_as_withdrawn() {
        let f = Fixture::new().await;
        let id = f.permission_ask().await;
        let ask = f.app.permissions.get(&id).unwrap();
        crate::permissions::record_card(&f.app, &ask).await;
        // Live: one pending card, not doubled by the in-memory one.
        let live: Vec<_> = f.entries().await;
        assert_eq!(
            live.iter()
                .filter(|e| e["ask_kind"] == "permission")
                .count(),
            1
        );
        f.app.permissions.take(&id).unwrap();
        let entries = f.entries().await;
        let card = entries
            .iter()
            .find(|e| e["ask_kind"] == "permission")
            .unwrap();
        assert_eq!(card["outcome"], "withdrawn");
    }

    const HOOK: &str = "/hooks/claude?task=@web&session=conv";

    fn config() -> Config {
        Config {
            home: std::env::temp_dir().join(format!("delilah-conv-{}", uuid::Uuid::new_v4())),
            addr: "127.0.0.1:7420".parse().unwrap(),
            allow_file_protocol: false,
            notify: false,
            ui_origin: None,
            agent_program: None,
            ..crate::config::Config::test_defaults()
        }
    }

    fn record(id: &str, conversation: bool) -> SessionRecord {
        SessionRecord {
            id: id.into(),
            task: "@web".into(),
            kind: SessionKind::Claude,
            label: "Idea".into(),
            primary: false,
            closed: false,
            read_only: false,
            conversation,
            step: None,
            agent: None,
        }
    }

    struct Fixture {
        app: AppState,
        /// Everything written to the session's terminal.
        typed: PathBuf,
        live: Live,
    }

    impl Fixture {
        /// A conversation session "conv" whose terminal is a raw `cat` into a file.
        async fn new() -> Self {
            let app = AppState::new(Store::in_memory().await.unwrap(), config());
            app.store
                .create_project(&delilah_core::Project {
                    name: "web".into(),
                    path: "/w/web".into(),
                    kind: delilah_core::ProjectKind::Repo,
                    workflow: "project".into(),
                    settings: Default::default(),
                    preview_command: None,
                })
                .await
                .unwrap();
            app.store
                .create_session(&record("conv", true))
                .await
                .unwrap();
            let typed =
                std::env::temp_dir().join(format!("delilah-typed-{}", uuid::Uuid::new_v4()));
            let mut cmd = CommandBuilder::new("bash");
            cmd.args([
                "--noprofile",
                "--norc",
                "-c",
                &format!("stty raw -echo; exec cat > {}", typed.display()),
            ]);
            let pty = delilah_agents::pty::PtySession::spawn(cmd, 80, 24, None).unwrap();
            let live = app
                .sessions
                .insert("conv", "@web", SessionKind::Claude, false, pty);
            live.set_idea(true);
            // The file exists once `stty` has run.
            for _ in 0..100 {
                if typed.exists() {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(50)).await;
            }
            Self { app, typed, live }
        }

        async fn call(&self, req: Request<Body>) -> (StatusCode, Value) {
            let res = crate::api::router(self.app.clone())
                .oneshot(req)
                .await
                .unwrap();
            let status = res.status();
            let body = axum::body::to_bytes(res.into_body(), usize::MAX)
                .await
                .unwrap();
            (status, serde_json::from_slice(&body).unwrap_or(Value::Null))
        }

        async fn post(&self, path: &str, body: Value) -> (StatusCode, Value) {
            let req = Request::post(path)
                .header("content-type", "application/json")
                .body(Body::from(body.to_string()))
                .unwrap();
            self.call(req).await
        }

        async fn hook(&self, body: Value) {
            assert_eq!(self.post(HOOK, body).await.0, StatusCode::NO_CONTENT);
        }

        async fn send(&self, text: &str) -> (StatusCode, Value) {
            self.post("/api/v1/sessions/conv/messages", json!({ "text": text }))
                .await
        }

        async fn conversation(&self) -> Value {
            let req = Request::get("/api/v1/sessions/conv/conversation")
                .body(Body::empty())
                .unwrap();
            let (status, body) = self.call(req).await;
            assert_eq!(status, StatusCode::OK);
            body
        }

        /// The terminal's input, once it has `len` bytes.
        async fn typed(&self, len: usize) -> String {
            for _ in 0..100 {
                let got = std::fs::read(&self.typed).unwrap_or_default();
                if got.len() >= len {
                    return String::from_utf8_lossy(&got).into_owned();
                }
                tokio::time::sleep(Duration::from_millis(50)).await;
            }
            String::from_utf8_lossy(&std::fs::read(&self.typed).unwrap_or_default()).into_owned()
        }

        async fn permission_ask(&self) -> String {
            let ask = crate::permissions::PermissionAsk {
                id: "ask-1".into(),
                request_id: "r-1".into(),
                task: "@web".into(),
                session: "conv".into(),
                tool: "Bash".into(),
                input: json!({ "command": "npm test" }),
                suggestion: Some(json!([{ "type": "setMode" }])),
                rule: Some("Bash(npm test)".into()),
                summary: "npm test".into(),
                at: Utc::now(),
            };
            let id = ask.id.clone();
            assert!(self.app.permissions.insert(ask));
            id
        }

        async fn entries(&self) -> Vec<Value> {
            self.conversation().await["entries"]
                .as_array()
                .unwrap()
                .clone()
        }
    }

    fn stop(message: &str) -> Value {
        json!({ "hook_event_name": "Stop", "last_assistant_message": message })
    }

    #[tokio::test]
    async fn an_unknown_session_is_not_found_and_a_shell_has_no_conversation() {
        let f = Fixture::new().await;
        let mut shell = record("sh", false);
        shell.kind = SessionKind::Shell;
        f.app.store.create_session(&shell).await.unwrap();
        let get = |id: &str| {
            Request::get(format!("/api/v1/sessions/{id}/conversation"))
                .body(Body::empty())
                .unwrap()
        };
        assert_eq!(f.call(get("nope")).await.0, StatusCode::NOT_FOUND);
        let (status, body) = f.call(get("sh")).await;
        assert_eq!(status, StatusCode::CONFLICT);
        assert_eq!(body["error"], "a shell session has no conversation");
    }

    fn fixture_bytes(name: &str) -> Vec<u8> {
        std::fs::read(format!(
            "{}/../delilah-agents/tests/fixtures/transcripts/{name}.jsonl",
            env!("CARGO_MANIFEST_DIR")
        ))
        .unwrap()
    }

    fn assistant_line(n: usize) -> String {
        format!(
            "{{\"type\":\"assistant\",\"uuid\":\"x{n}\",\"timestamp\":\"2025-02-01T10:00:00.000Z\",\"message\":{{\"id\":\"m{n}\",\"role\":\"assistant\",\"content\":[{{\"type\":\"text\",\"text\":\"t{n}\"}}]}}}}\n"
        )
    }

    impl Fixture {
        /// A plain task session (not an idea one) with a live terminal.
        async fn task_session(&self) -> Live {
            self.app
                .store
                .create_session(&record("task1", false))
                .await
                .unwrap();
            let mut cmd = CommandBuilder::new("sleep");
            cmd.arg("30");
            let pty = delilah_agents::pty::PtySession::spawn(cmd, 80, 24, None).unwrap();
            self.app
                .sessions
                .insert("task1", "@web", SessionKind::Claude, false, pty)
        }

        /// Puts `bytes` where the live session's hooks say its transcript is.
        fn transcript(&self, live: &Live, bytes: &[u8]) -> PathBuf {
            let root = self.app.config.claude_projects.clone();
            std::fs::create_dir_all(&root).unwrap();
            let path = root.join(format!("delilah-tr-{}.jsonl", uuid::Uuid::new_v4()));
            std::fs::write(&path, bytes).unwrap();
            live.set_transcript(path.clone());
            path
        }

        async fn get_of(&self, uri: &str) -> (StatusCode, Value) {
            self.call(Request::get(uri).body(Body::empty()).unwrap())
                .await
        }
    }

    #[tokio::test]
    async fn a_task_session_merges_the_transcript_with_stored_entries() {
        let f = Fixture::new().await;
        let live = f.task_session().await;
        let bytes = fixture_bytes("basic");
        f.transcript(&live, &bytes);
        f.app
            .store
            .add_entry(
                "task1",
                EntryKind::User,
                &json!({ "text": "mine", "state": "sent", "from": "view" }),
            )
            .await
            .unwrap();
        let (status, body) = f.get_of("/api/v1/sessions/task1/conversation").await;
        assert_eq!(status, StatusCode::OK);
        let entries = body["entries"].as_array().unwrap();
        assert_eq!(entries.len(), 9);
        assert_eq!(entries[0]["id"], "t:u1:0");
        let last = entries.last().unwrap();
        assert_eq!(
            (last["kind"].as_str(), last["text"].as_str()),
            (Some("user"), Some("mine"))
        );
        assert!(last["id"].is_string());
        assert!(entries.iter().all(|e| e["id"].is_string()));
        assert_eq!(body["cursor"], bytes.len().to_string());
        assert_eq!(body["complete"], true);
        assert_eq!(body["transcript"], "present");
        assert_eq!(body["runtime"], "pty");
    }

    #[tokio::test]
    async fn the_conversation_reports_the_sessions_real_runtime() {
        let f = Fixture::new().await;
        let mut task =
            delilah_core::Task::new(delilah_core::TaskKey::new("PROJ-1"), "t", "project");
        task.chat_mode = true;
        f.app.store.create_task(&task).await.unwrap();
        let mut rec = record("chat1", false);
        rec.task = "PROJ-1".into();
        f.app.store.create_session(&rec).await.unwrap();
        let (_, body) = f.get_of("/api/v1/sessions/chat1/conversation").await;
        assert_eq!(body["runtime"], "stream");
    }

    #[tokio::test]
    async fn a_cursor_returns_only_later_transcript_entries_and_all_stored_ones() {
        let f = Fixture::new().await;
        let live = f.task_session().await;
        let path = f.transcript(&live, &fixture_bytes("basic"));
        f.app
            .store
            .add_entry(
                "task1",
                EntryKind::User,
                &json!({ "text": "mine", "state": "sent", "from": "view" }),
            )
            .await
            .unwrap();
        let first = f.get_of("/api/v1/sessions/task1/conversation").await.1;
        let cursor = first["cursor"].as_str().unwrap().to_string();
        let mut more = std::fs::read(&path).unwrap();
        more.extend_from_slice(assistant_line(1).as_bytes());
        std::fs::write(&path, more).unwrap();
        let (status, body) = f
            .get_of(&format!(
                "/api/v1/sessions/task1/conversation?cursor={cursor}"
            ))
            .await;
        assert_eq!(status, StatusCode::OK);
        let texts: Vec<_> = body["entries"]
            .as_array()
            .unwrap()
            .iter()
            .map(|e| e["text"].as_str().unwrap().to_string())
            .collect();
        assert_eq!(texts, ["t1", "mine"]);
        let bad = f
            .get_of("/api/v1/sessions/task1/conversation?cursor=abc")
            .await;
        assert_eq!(bad.0, StatusCode::BAD_REQUEST);
    }

    #[tokio::test]
    async fn more_than_a_page_of_new_entries_is_incomplete() {
        let f = Fixture::new().await;
        let live = f.task_session().await;
        let lines: String = (0..600).map(assistant_line).collect();
        f.transcript(&live, lines.as_bytes());
        let first = f.get_of("/api/v1/sessions/task1/conversation").await.1;
        assert_eq!(first["entries"].as_array().unwrap().len(), 500);
        assert_eq!(first["complete"], false);
        let cursor = first["cursor"].as_str().unwrap();
        let second = f
            .get_of(&format!(
                "/api/v1/sessions/task1/conversation?cursor={cursor}"
            ))
            .await
            .1;
        assert_eq!(second["entries"].as_array().unwrap().len(), 100);
        assert_eq!(second["complete"], true);
    }

    #[tokio::test]
    async fn a_missing_transcript_is_pending_before_the_first_turn_and_missing_after() {
        let f = Fixture::new().await;
        let gone = f
            .app
            .config
            .claude_projects
            .join(format!("delilah-gone-{}.jsonl", uuid::Uuid::new_v4()));
        f.live.set_transcript(gone);
        f.app
            .store
            .add_entry("conv", EntryKind::Claude, &json!({ "text": "hola" }))
            .await
            .unwrap();
        let body = f.conversation().await;
        assert_eq!(body["transcript"], "pending");
        assert_eq!(body["entries"].as_array().unwrap().len(), 1);
        f.live.set_state(LiveState::Working);
        let body = f.conversation().await;
        assert_eq!(body["transcript"], "missing");
        assert_eq!(body["entries"][0]["text"], "hola");
    }

    #[tokio::test]
    async fn a_result_after_the_cursor_updates_the_earlier_tool_entry() {
        let f = Fixture::new().await;
        let live = f.task_session().await;
        let bytes = fixture_bytes("basic");
        f.transcript(&live, &bytes);
        let mut off = 0;
        for _ in 0..3 {
            off += bytes[off..].iter().position(|b| *b == b'\n').unwrap() + 1;
        }
        let body = f
            .get_of(&format!("/api/v1/sessions/task1/conversation?cursor={off}"))
            .await
            .1;
        let bash = body["entries"]
            .as_array()
            .unwrap()
            .iter()
            .find(|e| e["tool_use_id"] == "tb")
            .expect("the tool entry again");
        assert_eq!(bash["result"], "1 failed");
        assert_eq!(bash["id"], "t:a2:0");
    }

    #[tokio::test]
    async fn a_tool_path_inside_the_workspace_is_relative_and_outside_stays_absolute() {
        let f = Fixture::new().await;
        let live = f.task_session().await;
        let edit = |id: &str, path: &str| {
            format!(
                "{{\"type\":\"assistant\",\"uuid\":\"a{id}\",\"timestamp\":\"2025-02-01T10:00:00.000Z\",\"message\":{{\"id\":\"m{id}\",\"role\":\"assistant\",\"content\":[{{\"type\":\"tool_use\",\"id\":\"{id}\",\"name\":\"Edit\",\"input\":{{\"file_path\":\"{path}\",\"old_string\":\"a\",\"new_string\":\"b\"}}}}]}}}}\n"
            )
        };
        let lines = edit("in", "/w/web/src/a.rs") + &edit("out", "/elsewhere/b.rs");
        f.transcript(&live, lines.as_bytes());
        let body = f.get_of("/api/v1/sessions/task1/conversation").await.1;
        let path_of = |id: &str| {
            body["entries"]
                .as_array()
                .unwrap()
                .iter()
                .find(|e| e["tool_use_id"] == id)
                .map(|e| e["path"].clone())
        };
        assert_eq!(path_of("in"), Some(json!("src/a.rs")));
        assert_eq!(path_of("out"), Some(json!("/elsewhere/b.rs")));
    }

    #[tokio::test]
    async fn tool_detail_gives_the_full_call_or_404() {
        let f = Fixture::new().await;
        let live = f.task_session().await;
        f.transcript(&live, &fixture_bytes("large"));
        let (status, body) = f
            .get_of("/api/v1/sessions/task1/conversation/tools/tl")
            .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["input"]["command"], "cat big");
        assert_eq!(body["result"].as_str().unwrap().len(), 20000);
        assert_eq!(body["is_error"], false);
        for id in ["nope", "a.b"] {
            let uri = format!("/api/v1/sessions/task1/conversation/tools/{id}");
            assert_eq!(f.get_of(&uri).await.0, StatusCode::NOT_FOUND, "{id}");
        }
    }

    #[tokio::test]
    async fn a_transcript_outside_the_projects_folder_or_not_a_file_reads_as_missing() {
        let f = Fixture::new().await;
        let live = f.task_session().await;
        let root = f.app.config.claude_projects.clone();
        std::fs::create_dir_all(&root).unwrap();
        let outside =
            std::env::temp_dir().join(format!("delilah-out-{}.jsonl", uuid::Uuid::new_v4()));
        std::fs::write(&outside, fixture_bytes("basic")).unwrap();
        let link = root.join(format!("delilah-link-{}.jsonl", uuid::Uuid::new_v4()));
        std::os::unix::fs::symlink(&outside, &link).unwrap();
        let dir = root.join(format!("delilah-dir-{}.jsonl", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        live.set_state(LiveState::Working);
        for path in [outside, link, dir] {
            live.set_transcript(path);
            let (status, body) = f.get_of("/api/v1/sessions/task1/conversation").await;
            assert_eq!(status, StatusCode::OK);
            assert_eq!(body["transcript"], "missing");
            assert!(body["entries"].as_array().unwrap().is_empty());
            let uri = "/api/v1/sessions/task1/conversation/tools/ta";
            assert_eq!(f.get_of(uri).await.0, StatusCode::NOT_FOUND);
        }
    }

    #[tokio::test]
    async fn a_cursor_read_does_not_need_the_bytes_before_it() {
        let f = Fixture::new().await;
        let live = f.task_session().await;
        let prefix = vec![b'\xff'; 4096];
        let mut bytes = prefix.clone();
        bytes.extend_from_slice(b"\n");
        let cursor = bytes.len();
        bytes.extend_from_slice(assistant_line(7).as_bytes());
        f.transcript(&live, &bytes);
        let body = f
            .get_of(&format!(
                "/api/v1/sessions/task1/conversation?cursor={cursor}"
            ))
            .await
            .1;
        assert_eq!(body["entries"][0]["text"], "t7");
        assert_eq!(body["cursor"], bytes.len().to_string());
        assert_eq!(body["complete"], true);
    }

    #[tokio::test]
    async fn an_orphan_result_finds_its_tool_call_among_unparseable_earlier_lines() {
        let f = Fixture::new().await;
        let live = f.task_session().await;
        let mut bytes = b"not json at all\n".to_vec();
        bytes.extend_from_slice(&fixture_bytes("basic"));
        f.transcript(&live, &bytes);
        let mut off = 0;
        for _ in 0..4 {
            off += bytes[off..].iter().position(|b| *b == b'\n').unwrap() + 1;
        }
        let body = f
            .get_of(&format!("/api/v1/sessions/task1/conversation?cursor={off}"))
            .await
            .1;
        let bash = body["entries"]
            .as_array()
            .unwrap()
            .iter()
            .find(|e| e["tool_use_id"] == "tb")
            .expect("the tool entry again");
        assert_eq!(bash["result"], "1 failed");
    }

    #[tokio::test]
    async fn tool_detail_is_capped_at_a_megabyte() {
        let f = Fixture::new().await;
        let live = f.task_session().await;
        let big = "x".repeat(MAX_DETAIL + 10);
        let lines = format!(
            "{{\"type\":\"assistant\",\"uuid\":\"a\",\"message\":{{\"id\":\"m\",\"role\":\"assistant\",\"content\":[{{\"type\":\"tool_use\",\"id\":\"tbig\",\"name\":\"Bash\",\"input\":{{\"command\":\"{big}\"}}}}]}}}}\n\
             {{\"type\":\"user\",\"uuid\":\"u\",\"message\":{{\"role\":\"user\",\"content\":[{{\"type\":\"tool_result\",\"tool_use_id\":\"tbig\",\"content\":\"{big}\"}}]}}}}\n"
        );
        f.transcript(&live, lines.as_bytes());
        let (status, body) = f
            .get_of("/api/v1/sessions/task1/conversation/tools/tbig")
            .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["result"].as_str().unwrap().len(), MAX_DETAIL);
        assert!(body["input"].as_str().unwrap().len() <= MAX_DETAIL);
        assert_eq!(body["truncated"], true);
    }

    #[tokio::test]
    async fn the_conversation_lists_its_entries_in_order() {
        let f = Fixture::new().await;
        f.app
            .store
            .add_entry(
                "conv",
                EntryKind::User,
                &json!({ "text": "idea", "state": "delivered", "from": "view" }),
            )
            .await
            .unwrap();
        f.hook(stop("hola")).await;
        let body = f.conversation().await;
        let entries = body["entries"].as_array().unwrap();
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0]["kind"], "user");
        assert_eq!(entries[0]["text"], "idea");
        assert_eq!(entries[1]["kind"], "claude");
        assert_eq!(entries[1]["text"], "hola");
        assert_eq!(body["activity"], Value::Null);
        assert_eq!(body["needs_terminal"], false);
    }

    #[tokio::test]
    async fn messages_sent_while_idle_are_typed_and_recorded_sent() {
        let f = Fixture::new().await;
        f.live.set_state(LiveState::Waiting);
        let (status, entry) = f.send("  hola  ").await;
        assert_eq!(status, StatusCode::CREATED);
        assert_eq!(entry["state"], "sent");
        assert_eq!(entry["from"], "view");
        assert_eq!(entry["text"], "hola");
        assert_eq!(f.typed(5).await, "hola\r");
        assert_eq!(f.entries().await.len(), 1);
        assert_eq!(f.send("  ").await.0, StatusCode::BAD_REQUEST);
    }

    #[tokio::test]
    async fn a_sent_message_updates_the_sessions_last_activity() {
        let f = Fixture::new().await;
        f.live.set_state(LiveState::Waiting);
        assert_eq!(f.send("hola").await.0, StatusCode::CREATED);
        let extras = f.app.store.session_extras("conv").await.unwrap();
        assert_eq!(extras.last_message.as_deref(), Some("hola"));
        assert!(extras.last_activity_at.is_some());
    }

    #[tokio::test]
    async fn messages_sent_while_working_are_queued_and_typed_together_after_stop() {
        let f = Fixture::new().await;
        f.live.set_state(LiveState::Working);
        for text in ["a", "b"] {
            let (status, entry) = f.send(text).await;
            assert_eq!(status, StatusCode::CREATED);
            assert_eq!(entry["state"], "queued");
        }
        assert_eq!(
            std::fs::read(&f.typed).unwrap_or_default(),
            b"",
            "nothing typed yet"
        );

        f.hook(stop("listo")).await;
        let expected = "\x1b[200~a\n\nb\x1b[201~\r";
        assert_eq!(f.typed(expected.len()).await, expected);
        let states: Vec<_> = f
            .entries()
            .await
            .iter()
            .filter(|e| e["kind"] == "user")
            .map(|e| e["state"].clone())
            .collect();
        assert_eq!(states, [json!("sent"), json!("sent")]);
    }

    #[tokio::test]
    async fn a_queued_message_can_be_removed_but_a_sent_one_cannot() {
        let f = Fixture::new().await;
        f.live.set_state(LiveState::Waiting);
        let sent = f.send("now").await.1["id"].as_str().unwrap().to_string();
        f.live.set_state(LiveState::Working);
        let queued = f.send("later").await.1["id"].as_str().unwrap().to_string();
        let delete = |id: String| {
            Request::delete(format!("/api/v1/sessions/conv/messages/{id}"))
                .body(Body::empty())
                .unwrap()
        };
        assert_eq!(f.call(delete(sent.clone())).await.0, StatusCode::CONFLICT);
        assert_eq!(
            f.call(delete(queued.clone())).await.0,
            StatusCode::NO_CONTENT
        );
        assert_eq!(f.call(delete(queued)).await.0, StatusCode::CONFLICT);
        assert_eq!(f.entries().await.len(), 1);
    }

    #[tokio::test]
    async fn stop_writes_escape_withdraws_pending_cards_and_keeps_the_queue() {
        let f = Fixture::new().await;
        f.live.set_state(LiveState::Working);
        f.live.set_activity(Some("Leyendo x".into()));
        f.send("later").await;
        let card = json!({ "hook_event_name": "PreToolUse", "tool_name": "AskUserQuestion", "tool_input": { "questions": [{
            "question": "¿Cuál?", "header": "H", "multiSelect": false,
            "options": [{ "label": "A", "description": "a" }, { "label": "B", "description": "b" }]
        }]}});
        let ask = tokio::spawn({
            let f = Fixture {
                app: f.app.clone(),
                typed: f.typed.clone(),
                live: f.live.clone(),
            };
            async move {
                f.post("/hooks/claude/ask?task=@web&session=conv", card)
                    .await
            }
        });
        for _ in 0..100 {
            if !f.app.asks.list().is_empty() {
                break;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        assert_eq!(f.app.asks.list().len(), 1);

        let (status, _) = f.post("/api/v1/sessions/conv/stop", json!({})).await;
        assert_eq!(status, StatusCode::NO_CONTENT);
        assert_eq!(f.typed(1).await, "\x1b", "only the ESC is typed");
        assert!(f.app.asks.list().is_empty());
        assert_eq!(ask.await.unwrap().1, json!({}), "the hook lets go");
        let entries = f.entries().await;
        let card = entries.iter().find(|e| e["kind"] == "card").unwrap();
        assert_eq!(card["outcome"], "withdrawn");
        let user = entries.iter().find(|e| e["kind"] == "user").unwrap();
        assert_eq!(user["state"], "queued", "kept, not sent");
        assert_eq!(f.conversation().await["activity"], Value::Null);
        assert_eq!(f.live.state(), LiveState::Waiting);
        // It goes out at the next turn's end.
        f.hook(stop("")).await;
        let expected = "\x1blater\r";
        assert_eq!(f.typed(expected.len()).await, expected);
    }

    #[tokio::test]
    async fn stop_without_a_queue_leaves_the_session_waiting() {
        let f = Fixture::new().await;
        f.live.set_state(LiveState::Working);
        let (status, _) = f.post("/api/v1/sessions/conv/stop", json!({})).await;
        assert_eq!(status, StatusCode::NO_CONTENT);
        assert_eq!(f.typed(1).await, "\x1b");
        assert_eq!(f.live.state(), LiveState::Waiting);
        let (status, _) = f.post("/api/v1/sessions/other/stop", json!({})).await;
        assert_eq!(status, StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn stop_records_a_stopped_marker_in_the_conversation() {
        let f = Fixture::new().await;
        f.live.set_state(LiveState::Working);
        let (status, _) = f.post("/api/v1/sessions/conv/stop", json!({})).await;
        assert_eq!(status, StatusCode::NO_CONTENT);
        let entries = f.entries().await;
        let marker = entries.iter().find(|e| e["kind"] == "marker").unwrap();
        assert_eq!(marker["marker"], "stopped");
        assert!(marker["id"].is_string());
    }

    #[tokio::test]
    async fn stop_does_not_wait_for_a_message_being_typed() {
        let f = Fixture::new().await;
        f.live.set_state(LiveState::Working);
        let _typing = f.live.typing.lock().await;
        let (status, _) = tokio::time::timeout(
            Duration::from_secs(5),
            f.post("/api/v1/sessions/conv/stop", json!({})),
        )
        .await
        .expect("Detener is immediate");
        assert_eq!(status, StatusCode::NO_CONTENT);
        assert_eq!(f.live.state(), LiveState::Waiting);
    }

    #[tokio::test]
    async fn stop_with_only_background_work_and_no_turn_applies_the_held_stop() {
        use delilah_agents::stream::{StreamEvent, TaskEvent, TaskKind};
        let f = Fixture::new().await;
        let _ = f.live.runtime.kill();
        let mut cmd = tokio::process::Command::new("sleep");
        cmd.arg("5");
        let (session, _rx) = delilah_agents::stream::StreamSession::spawn(cmd).unwrap();
        let session = std::sync::Arc::new(session);
        let live =
            f.app
                .sessions
                .insert("conv", "@web", SessionKind::Claude, false, session.clone());
        live.set_idea(true);
        live.update_progress(|p| {
            crate::progress::apply(
                p,
                &StreamEvent::Task(TaskEvent::Started {
                    task_id: "bg-1".into(),
                    tool_use_id: None,
                    kind: TaskKind::Command,
                    description: "sleep".into(),
                    background: true,
                }),
                Utc::now(),
            )
        });
        assert!(live.progress().turn.is_none());
        assert!(live.hold_stop_if_background(stop("listo")));
        live.set_state(LiveState::Working);
        let (status, _) = f.post("/api/v1/sessions/conv/stop", json!({})).await;
        session.kill();
        assert_eq!(status, StatusCode::NO_CONTENT);
        assert_eq!(live.state(), LiveState::Waiting);
        assert!(!live.has_held_stop());
        assert_eq!(live.progress().background[0].state, "stopped");
        assert!(
            f.app.store.attention("conv").await.unwrap().is_some(),
            "the held Stop applied: the end of turn asks for the user"
        );
        let said = f.app.store.entries("conv").await.unwrap();
        assert!(said.iter().any(|e| e.body["text"] == "listo"), "{said:?}");
    }

    #[tokio::test]
    async fn stop_between_a_prompt_and_its_init_leaves_the_state_to_the_result() {
        let f = Fixture::new().await;
        let live = stream_live(&f);
        assert!(live.progress().turn.is_none());
        assert!(!live.progress().has_background() && !live.has_held_stop());
        let (status, _) = f.post("/api/v1/sessions/conv/stop", json!({})).await;
        assert_eq!(status, StatusCode::NO_CONTENT);
        assert_eq!(
            live.state(),
            LiveState::Working,
            "the interrupt result sets it"
        );
    }

    #[tokio::test]
    async fn stop_asks_the_agent_to_stop_each_running_background_task() {
        use delilah_agents::stream::{StreamEvent, TaskEvent, TaskKind};
        let f = Fixture::new().await;
        let _ = f.live.runtime.kill();
        let dir = std::env::temp_dir().join(format!("delilah-stop-bg-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let log = dir.join("stdin.log");
        let mut cmd = tokio::process::Command::new("bash");
        cmd.arg("-c").arg("cat >> \"$1\"").arg("_").arg(&log);
        let (session, _rx) = delilah_agents::stream::StreamSession::spawn(cmd).unwrap();
        let session = std::sync::Arc::new(session);
        let live =
            f.app
                .sessions
                .insert("conv", "@web", SessionKind::Claude, false, session.clone());
        for id in ["bg-1", "bg-2", "bg-done"] {
            live.update_progress(|p| {
                crate::progress::apply(
                    p,
                    &StreamEvent::Task(TaskEvent::Started {
                        task_id: id.into(),
                        tool_use_id: None,
                        kind: TaskKind::Command,
                        description: id.into(),
                        background: true,
                    }),
                    Utc::now(),
                )
            });
        }
        live.update_progress(|p| {
            p.background
                .iter_mut()
                .find(|b| b.task_id == "bg-done")
                .unwrap()
                .state = "completed";
            true
        });
        let (status, _) = f.post("/api/v1/sessions/conv/stop", json!({})).await;
        assert_eq!(status, StatusCode::NO_CONTENT);
        let mut stopped = vec![];
        for _ in 0..100 {
            let text = std::fs::read_to_string(&log).unwrap_or_default();
            stopped = text
                .lines()
                .filter_map(|l| serde_json::from_str::<Value>(l).ok())
                .filter(|v| v["request"]["subtype"] == "stop_task")
                .map(|v| v["request"]["task_id"].as_str().unwrap().to_string())
                .collect();
            if stopped.len() >= 2 {
                break;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        session.kill();
        let _ = std::fs::remove_dir_all(&dir);
        stopped.sort();
        assert_eq!(stopped, ["bg-1", "bg-2"]);
    }

    #[tokio::test]
    async fn stop_on_a_stream_interrupts_keeps_the_session_and_the_next_message_starts_a_turn() {
        use delilah_agents::stream::StreamEvent;
        let f = Fixture::new().await;
        let _ = f.live.runtime.kill();
        let script = concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../delilah-agents/tests/fixtures/fake-claude-stream.sh"
        );
        let (session, _rx) =
            delilah_agents::stream::StreamSession::spawn(tokio::process::Command::new(script))
                .unwrap();
        let session = std::sync::Arc::new(session);
        let mut events = session.subscribe();
        let live =
            f.app
                .sessions
                .insert("conv", "@web", SessionKind::Claude, false, session.clone());
        live.set_idea(true);
        crate::stream_events::spawn_pump(&f.app, "conv", "@web", session.take_events().unwrap());

        // A turn that hangs until it is interrupted.
        let (status, _) = f.send("WAIT here").await;
        assert_eq!(status, StatusCode::CREATED);
        assert_eq!(live.state(), LiveState::Working);
        let (status, _) = f.post("/api/v1/sessions/conv/stop", json!({})).await;
        assert_eq!(status, StatusCode::NO_CONTENT);

        // No Stop hook comes: the turn's result makes the session wait.
        for _ in 0..100 {
            if live.state() == LiveState::Waiting {
                break;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        assert_eq!(live.state(), LiveState::Waiting);
        assert!(!session.has_exited(), "the session stays live");
        let entries = f.entries().await;
        assert!(
            entries
                .iter()
                .any(|e| e["kind"] == "marker" && e["marker"] == "stopped")
        );

        // The next message starts a new turn.
        let (status, _) = f.send("again").await;
        assert_eq!(status, StatusCode::CREATED);
        let started = tokio::time::timeout(Duration::from_secs(5), async {
            loop {
                if let Ok(StreamEvent::TextDelta { message, .. }) = events.recv().await
                    && message == "msg_2"
                {
                    return;
                }
            }
        })
        .await;
        assert!(started.is_ok(), "the second message got a turn");
        session.kill();
    }

    #[tokio::test]
    async fn stop_refuses_a_session_that_is_not_a_conversation() {
        let f = Fixture::new().await;
        f.app
            .store
            .create_session(&record("plain", false))
            .await
            .unwrap();
        let (status, _) = f.post("/api/v1/sessions/plain/stop", json!({})).await;
        assert_eq!(status, StatusCode::CONFLICT);
    }

    #[tokio::test]
    async fn messages_lose_control_characters_and_are_capped() {
        let f = Fixture::new().await;
        f.live.set_state(LiveState::Waiting);
        assert_eq!(f.send("\x1b\x03\x04").await.0, StatusCode::BAD_REQUEST);
        let long = "x".repeat(16_001);
        assert_eq!(f.send(&long).await.0, StatusCode::BAD_REQUEST);
        let (status, entry) = f.send("a\x1b[200~b").await;
        assert_eq!(status, StatusCode::CREATED);
        assert_eq!(entry["text"], "a[200~b");
        assert_eq!(f.typed(8).await, "a[200~b\r");
    }

    #[tokio::test]
    async fn another_sessions_queued_message_cannot_be_removed() {
        let f = Fixture::new().await;
        f.app
            .store
            .create_session(&record("other", true))
            .await
            .unwrap();
        let theirs = f
            .app
            .store
            .add_entry(
                "other",
                EntryKind::User,
                &json!({ "text": "x", "state": "queued", "from": "view" }),
            )
            .await
            .unwrap();
        let req = Request::delete(format!("/api/v1/sessions/conv/messages/{}", theirs.id))
            .body(Body::empty())
            .unwrap();
        assert_eq!(f.call(req).await.0, StatusCode::CONFLICT);
        assert_eq!(f.app.store.entries("other").await.unwrap().len(), 1);
    }

    #[tokio::test]
    async fn a_prompt_typed_in_the_terminal_is_recorded_once() {
        let f = Fixture::new().await;
        // As a launch with a prompt leaves it.
        f.app
            .store
            .add_entry(
                "conv",
                EntryKind::User,
                &json!({ "text": "mi idea", "state": "sent", "from": "view" }),
            )
            .await
            .unwrap();
        f.hook(json!({ "hook_event_name": "UserPromptSubmit", "prompt": "mi idea" }))
            .await;
        let entries = f.entries().await;
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0]["state"], "delivered");
        assert_eq!(entries[0]["from"], "view");

        f.hook(json!({ "hook_event_name": "UserPromptSubmit", "prompt": "desde la terminal" }))
            .await;
        let entries = f.entries().await;
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[1]["text"], "desde la terminal");
        assert_eq!(entries[1]["from"], "terminal");
        assert_eq!(entries[1]["state"], "delivered");
    }

    #[tokio::test]
    async fn an_undelivered_sent_message_does_not_hide_the_next_prompt() {
        let f = Fixture::new().await;
        for text in ["nunca llega", "llega"] {
            let body = json!({ "text": text, "state": "sent", "from": "view" });
            f.app
                .store
                .add_entry("conv", EntryKind::User, &body)
                .await
                .unwrap();
        }
        f.hook(json!({ "hook_event_name": "UserPromptSubmit", "prompt": "llega" }))
            .await;
        let entries = f.entries().await;
        assert_eq!(entries.len(), 2, "no duplicate from the terminal");
        assert!(entries.iter().all(|e| e["state"] == "delivered"));
        assert!(entries.iter().all(|e| e["from"] == "view"));
    }

    #[tokio::test]
    async fn two_flushes_type_each_queued_message_once() {
        let f = Fixture::new().await;
        for text in ["a", "b"] {
            let body = json!({ "text": text, "state": "queued", "from": "view" });
            f.app
                .store
                .add_entry("conv", EntryKind::User, &body)
                .await
                .unwrap();
        }
        tokio::join!(
            flush_queue(&f.app, &f.live),
            flush_queue(&f.app, &f.live),
            flush_queue(&f.app, &f.live)
        );
        let expected = "\x1b[200~a\n\nb\x1b[201~\r";
        assert_eq!(f.typed(expected.len()).await, expected);
        tokio::time::sleep(Duration::from_millis(300)).await;
        assert_eq!(f.typed(0).await, expected, "typed once");
    }

    #[tokio::test]
    async fn a_message_claimed_by_a_flush_cannot_be_removed() {
        let f = Fixture::new().await;
        f.live.set_state(LiveState::Working);
        let id = f.send("later").await.1["id"].as_str().unwrap().to_string();
        f.app.store.claim_queued("conv").await.unwrap();
        let req = Request::delete(format!("/api/v1/sessions/conv/messages/{id}"))
            .body(Body::empty())
            .unwrap();
        assert_eq!(f.call(req).await.0, StatusCode::CONFLICT);
        assert_eq!(f.entries().await[0]["state"], "sent");
    }

    #[tokio::test]
    async fn a_task_session_takes_messages_like_an_idea() {
        let f = Fixture::new().await;
        let live = f.task_session().await;
        let msg = |text: &str| json!({ "text": text });
        live.set_state(LiveState::Waiting);
        let (status, sent) = f.post("/api/v1/sessions/task1/messages", msg("hola")).await;
        assert_eq!(status, StatusCode::CREATED);
        assert_eq!(sent["state"], "sent");
        assert!(sent["id"].is_string());

        live.set_state(LiveState::Working);
        let (_, queued) = f
            .post("/api/v1/sessions/task1/messages", msg("luego"))
            .await;
        assert_eq!(queued["state"], "queued");
        let stored = f.app.store.entries("task1").await.unwrap();
        assert_eq!(stored.len(), 2);

        // Removing takes the string id; a transcript id or a number-less one is not found.
        let delete = |id: &str| {
            Request::delete(format!("/api/v1/sessions/task1/messages/{id}"))
                .body(Body::empty())
                .unwrap()
        };
        assert_eq!(f.call(delete("t:u1:0")).await.0, StatusCode::NOT_FOUND);
        assert_eq!(f.call(delete("abc")).await.0, StatusCode::NOT_FOUND);
        let id = queued["id"].as_str().unwrap();
        assert_eq!(f.call(delete(id)).await.0, StatusCode::NO_CONTENT);
        assert_eq!(f.app.store.entries("task1").await.unwrap().len(), 1);
    }

    #[tokio::test]
    async fn a_task_queue_is_typed_at_the_turn_end_and_stop_keeps_it() {
        let f = Fixture::new().await;
        // A task session whose terminal is a raw `cat`, as the idea one.
        let typed = std::env::temp_dir().join(format!("delilah-typed-{}", uuid::Uuid::new_v4()));
        let mut cmd = CommandBuilder::new("bash");
        cmd.args([
            "--noprofile",
            "--norc",
            "-c",
            &format!("stty raw -echo; exec cat > {}", typed.display()),
        ]);
        f.app
            .store
            .create_session(&record("task1", false))
            .await
            .unwrap();
        let pty = delilah_agents::pty::PtySession::spawn(cmd, 80, 24, None).unwrap();
        let live = f
            .app
            .sessions
            .insert("task1", "@web", SessionKind::Claude, false, pty);
        for _ in 0..100 {
            if typed.exists() {
                break;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
        live.set_state(LiveState::Working);
        f.post(
            "/api/v1/sessions/task1/messages",
            json!({ "text": "luego" }),
        )
        .await;
        let (status, _) = f.post("/api/v1/sessions/task1/stop", json!({})).await;
        assert_eq!(status, StatusCode::NO_CONTENT);
        let queued = f.app.store.queued_entries("task1").await.unwrap();
        assert_eq!(queued.len(), 1, "stop keeps the queue");

        let url = "/hooks/claude?task=@web&session=task1";
        let (status, _) = f.post(url, stop("listo")).await;
        assert_eq!(status, StatusCode::NO_CONTENT);
        let expected = "\x1bluego\r";
        for _ in 0..100 {
            if std::fs::read(&typed).unwrap_or_default().len() >= expected.len() {
                break;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
        assert_eq!(std::fs::read_to_string(&typed).unwrap(), expected);
        assert!(
            f.app
                .store
                .queued_entries("task1")
                .await
                .unwrap()
                .is_empty()
        );
        // A task's own Claude messages live in its transcript, not in the store (the stop
        // marker does: it is in no transcript).
        let kinds: Vec<_> = f
            .app
            .store
            .entries("task1")
            .await
            .unwrap()
            .into_iter()
            .filter(|e| e.body.get("marker").is_none())
            .map(|e| e.kind)
            .collect();
        assert_eq!(kinds, [EntryKind::User]);
    }

    #[tokio::test]
    async fn a_shell_and_a_closed_session_refuse_messages() {
        let f = Fixture::new().await;
        let mut shell = record("sh", false);
        shell.kind = SessionKind::Shell;
        f.app.store.create_session(&shell).await.unwrap();
        let mut closed = record("old", false);
        closed.closed = true;
        f.app.store.create_session(&closed).await.unwrap();
        for id in ["sh", "old"] {
            let (status, _) = f
                .post(
                    &format!("/api/v1/sessions/{id}/messages"),
                    json!({ "text": "x" }),
                )
                .await;
            assert_eq!(status, StatusCode::CONFLICT, "{id}");
            let (status, _) = f
                .post(&format!("/api/v1/sessions/{id}/stop"), json!({}))
                .await;
            assert_eq!(status, StatusCode::CONFLICT, "{id}");
        }
        let (_, body) = f
            .post("/api/v1/sessions/sh/messages", json!({ "text": "x" }))
            .await;
        assert_eq!(body["error"], "a shell session has no conversation");
    }

    #[tokio::test]
    async fn a_task_session_needs_the_terminal_on_a_permission_prompt_or_a_dialog() {
        let f = Fixture::new().await;
        let live = f.task_session().await;
        let url = "/hooks/claude?task=@web&session=task1";
        let needs = || live.needs_terminal();
        for kind in ["permission_prompt", "elicitation_dialog"] {
            let hook = json!({ "hook_event_name": "Notification", "notification_type": kind });
            assert_eq!(f.post(url, hook).await.0, StatusCode::NO_CONTENT);
            assert!(needs(), "{kind}");
            let post_tool = json!({ "hook_event_name": "PostToolUse", "tool_name": "Bash",
                "tool_input": { "command": "ls" } });
            f.post(url, post_tool).await;
            assert!(!needs());
        }
        let hook =
            json!({ "hook_event_name": "Notification", "notification_type": "permission_prompt" });
        f.post(url, hook).await;
        f.post(
            url,
            json!({ "hook_event_name": "UserPromptSubmit", "prompt": "sigue" }),
        )
        .await;
        assert!(!needs());
        assert_eq!(
            f.get_of("/api/v1/sessions/task1/conversation").await.1["needs_terminal"],
            false
        );
    }

    fn ask_transcript(tool_use_id: &str) -> String {
        format!(
            "{{\"type\":\"assistant\",\"uuid\":\"a1\",\"timestamp\":\"2025-02-01T10:00:00.000Z\",\"message\":{{\"id\":\"m1\",\"role\":\"assistant\",\"content\":[{{\"type\":\"tool_use\",\"id\":\"{tool_use_id}\",\"name\":\"AskUserQuestion\",\"input\":{{\"questions\":[]}}}}]}}}}\n"
        ) + &assistant_line(2)
    }

    async fn add_card(f: &Fixture, session: &str, ask: &str, tool_use_id: Option<&str>) {
        let mut card = Card::pending(ask, &json!([]), None);
        card.tool_use_id = tool_use_id.map(str::to_string);
        f.app
            .store
            .add_entry(
                session,
                EntryKind::Card,
                &serde_json::to_value(card).unwrap(),
            )
            .await
            .unwrap();
    }

    #[tokio::test]
    async fn a_card_replaces_its_ask_tool_entry_and_an_unmatched_one_stays() {
        let f = Fixture::new().await;
        let live = f.task_session().await;
        f.transcript(&live, ask_transcript("toolu_1").as_bytes());
        add_card(&f, "task1", "ask-1", Some("toolu_1")).await;
        add_card(&f, "task1", "ask-old", None).await;
        let body = f.get_of("/api/v1/sessions/task1/conversation").await.1;
        let entries = body["entries"].as_array().unwrap();
        assert!(entries.iter().all(|e| e["kind"] != "tool"), "tool dropped");
        let pos = |ask: &str| entries.iter().position(|e| e["ask"] == ask).unwrap();
        // The matched card sits where the tool was: first, before the text after it.
        assert_eq!(pos("ask-1"), 0);
        assert_eq!(entries[0]["at"], "2025-02-01T10:00:00.000Z");
        assert_eq!(entries[0]["tool_use_id"], "toolu_1");
        assert_eq!(entries.iter().filter(|e| e["ask"] == "ask-1").count(), 1);
        // The unmatched one keeps its own time (now, so after the transcript's text).
        assert_eq!(pos("ask-old"), 2);
    }

    #[tokio::test]
    async fn an_idea_with_a_transcript_hides_stored_messages_and_without_one_keeps_them() {
        let f = Fixture::new().await;
        for (kind, body) in [
            (
                EntryKind::User,
                json!({ "text": "idea", "state": "delivered", "from": "view" }),
            ),
            (
                EntryKind::User,
                json!({ "text": "sent", "state": "sent", "from": "view" }),
            ),
            (
                EntryKind::User,
                json!({ "text": "later", "state": "queued", "from": "view" }),
            ),
            (EntryKind::Claude, json!({ "text": "hola" })),
        ] {
            f.app.store.add_entry("conv", kind, &body).await.unwrap();
        }
        add_card(&f, "conv", "a", None).await;
        let without = f.entries().await;
        assert_eq!(without.len(), 5);

        f.transcript(&f.live, &fixture_bytes("basic"));
        let with = f.entries().await;
        let stored: Vec<_> = with
            .iter()
            .filter(|e| !e["id"].as_str().unwrap().starts_with("t:"))
            .map(|e| e["kind"].as_str().unwrap().to_string())
            .collect();
        // The card, the sent message (the transcript may not have it yet) and the queued one.
        assert_eq!(stored.len(), 3, "{stored:?}");
        assert!(stored.contains(&"card".to_string()));
        assert!(
            with.iter()
                .any(|e| e["text"] == "sent" && e["state"] == "sent")
        );
        assert!(with.iter().all(|e| e["text"] != "idea"));
        assert!(
            with.iter()
                .any(|e| e["text"] == "later" && e["state"] == "queued")
        );
    }

    #[tokio::test]
    async fn two_concurrent_sends_to_an_idle_session_never_interleave() {
        let f = Fixture::new().await;
        let ((s1, a), (s2, b)) = tokio::join!(f.send("alpha"), f.send("bravo"));
        assert_eq!((s1, s2), (StatusCode::CREATED, StatusCode::CREATED));
        let mut states = [
            a["state"].as_str().unwrap().to_string(),
            b["state"].as_str().unwrap().to_string(),
        ];
        states.sort();
        assert_eq!(states, ["queued", "sent"]);
        let (first, second) = if a["state"] == "sent" {
            ("alpha", "bravo")
        } else {
            ("bravo", "alpha")
        };
        let typed = f.typed(first.len() + 1).await;
        tokio::time::sleep(Duration::from_millis(400)).await;
        assert_eq!(typed, format!("{first}\r"));
        let typed = String::from_utf8_lossy(&std::fs::read(&f.typed).unwrap()).into_owned();
        assert!(!typed.contains(second), "{typed:?}");
    }

    #[tokio::test]
    async fn a_message_after_stop_is_typed_with_the_queued_ones_first() {
        let f = Fixture::new().await;
        f.live.set_state(LiveState::Working);
        let (_, queued) = f.send("uno").await;
        assert_eq!(queued["state"], "queued");
        let (status, _) = f.post("/api/v1/sessions/conv/stop", json!({})).await;
        assert_eq!(status, StatusCode::NO_CONTENT);
        let (_, entry) = f.send("dos").await;
        assert_eq!(entry["state"], "sent");
        let typed = f.typed(1 + 200 + 3 + 6 + 1).await;
        assert!(typed.contains("\x1b[200~uno\n\ndos\x1b[201~"), "{typed:?}");
        let states: Vec<_> = f
            .entries()
            .await
            .iter()
            .filter(|e| e["kind"] == "user")
            .map(|e| e["state"].as_str().unwrap().to_string())
            .collect();
        assert_eq!(states, ["sent", "sent"]);
    }

    #[tokio::test]
    async fn the_queue_is_capped_by_messages_and_by_characters() {
        let f = Fixture::new().await;
        f.live.set_state(LiveState::Working);
        for n in 0..MAX_QUEUED {
            assert_eq!(f.send(&format!("m{n}")).await.0, StatusCode::CREATED);
        }
        let (status, body) = f.send("one more").await;
        assert_eq!(status, StatusCode::CONFLICT);
        assert!(body["error"].as_str().unwrap().contains("too many queued"));

        let g = Fixture::new().await;
        g.live.set_state(LiveState::Working);
        let big = "x".repeat(MAX_MESSAGE_CHARS);
        for _ in 0..MAX_QUEUED_CHARS / MAX_MESSAGE_CHARS {
            assert_eq!(g.send(&big).await.0, StatusCode::CREATED);
        }
        assert_eq!(g.send("y").await.0, StatusCode::CONFLICT);
    }

    #[tokio::test]
    async fn an_incremental_poll_shows_the_card_once_at_its_tool_time() {
        let f = Fixture::new().await;
        let live = f.task_session().await;
        let path = f.transcript(&live, ask_transcript("toolu_1").as_bytes());
        add_card(&f, "task1", "ask-1", Some("toolu_1")).await;
        let first = f.get_of("/api/v1/sessions/task1/conversation").await.1;
        let cursor = first["cursor"].as_str().unwrap().to_string();
        let mut more = std::fs::read(&path).unwrap();
        more.extend_from_slice(assistant_line(3).as_bytes());
        std::fs::write(&path, more).unwrap();
        let body = f
            .get_of(&format!(
                "/api/v1/sessions/task1/conversation?cursor={cursor}"
            ))
            .await
            .1;
        let entries = body["entries"].as_array().unwrap();
        assert!(entries.iter().all(|e| e["kind"] != "tool"), "{entries:?}");
        let cards: Vec<_> = entries.iter().filter(|e| e["ask"] == "ask-1").collect();
        assert_eq!(cards.len(), 1);
        assert_eq!(cards[0]["at"], "2025-02-01T10:00:00.000Z");
    }

    fn card_hook() -> Value {
        json!({ "hook_event_name": "PreToolUse", "tool_name": "AskUserQuestion", "tool_input": { "questions": [{
            "question": "¿Cuál?", "header": "H", "multiSelect": false,
            "options": [{ "label": "A", "description": "a" }, { "label": "B", "description": "b" }]
        }]}})
    }

    #[tokio::test]
    async fn a_message_sent_while_a_card_is_pending_is_queued() {
        let f = Fixture::new().await;
        let ask = tokio::spawn({
            let f = Fixture {
                app: f.app.clone(),
                typed: f.typed.clone(),
                live: f.live.clone(),
            };
            async move {
                f.post("/hooks/claude/ask?task=@web&session=conv", card_hook())
                    .await
            }
        });
        for _ in 0..100 {
            if !f.app.asks.list().is_empty() {
                break;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        assert_eq!(f.live.state(), LiveState::Waiting);
        let (status, entry) = f.send("espera").await;
        assert_eq!(status, StatusCode::CREATED);
        assert_eq!(entry["state"], "queued");
        assert_eq!(std::fs::read(&f.typed).unwrap_or_default(), b"");
        ask.abort();
    }

    #[tokio::test]
    async fn a_pending_card_without_a_waiting_ask_is_reported_withdrawn() {
        let f = Fixture::new().await;
        let card = Card::pending("ghost", &json!([]), None);
        f.app
            .store
            .add_entry(
                "conv",
                EntryKind::Card,
                &serde_json::to_value(card).unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(f.entries().await[0]["outcome"], "withdrawn");
    }

    #[tokio::test]
    async fn stop_records_claudes_last_message() {
        let f = Fixture::new().await;
        f.hook(stop("Esto es lo que encontré.")).await;
        f.hook(json!({ "hook_event_name": "Stop" })).await;
        let entries = f.entries().await;
        assert_eq!(entries.len(), 1, "a turn without text adds nothing");
        assert_eq!(entries[0]["kind"], "claude");
        assert_eq!(entries[0]["text"], "Esto es lo que encontré.");
    }

    #[tokio::test]
    async fn post_tool_use_sets_activity_and_stop_clears_it() {
        let f = Fixture::new().await;
        f.hook(
            json!({ "hook_event_name": "PostToolUse", "tool_name": "Read",
            "tool_input": { "file_path": "src/a.rs" } }),
        )
        .await;
        assert_eq!(f.conversation().await["activity"], "Leyendo src/a.rs");
        f.hook(stop("ok")).await;
        assert_eq!(f.conversation().await["activity"], Value::Null);
    }

    #[tokio::test]
    async fn pre_tool_use_sets_activity_and_stop_clears_it() {
        let f = Fixture::new().await;
        f.hook(
            json!({ "hook_event_name": "PreToolUse", "tool_name": "Read",
            "tool_input": { "file_path": "src/a.rs" } }),
        )
        .await;
        assert_eq!(f.conversation().await["activity"], "Leyendo src/a.rs");
        f.hook(stop("ok")).await;
        assert_eq!(f.conversation().await["activity"], Value::Null);
    }

    #[tokio::test]
    async fn the_conversation_carries_the_live_progress_of_a_stream_session_only() {
        let f = Fixture::new().await;
        // A terminal session: null, but present.
        assert_eq!(f.conversation().await["progress"], Value::Null);
        assert!(
            f.conversation()
                .await
                .as_object()
                .unwrap()
                .contains_key("progress")
        );

        let _ = f.live.runtime.kill();
        let script = concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../delilah-agents/tests/fixtures/fake-claude-stream.sh"
        );
        let (session, _rx) =
            delilah_agents::stream::StreamSession::spawn(tokio::process::Command::new(script))
                .unwrap();
        let live = f.app.sessions.insert(
            "conv",
            "@web",
            SessionKind::Claude,
            false,
            std::sync::Arc::new(session),
        );
        let empty = f.conversation().await;
        assert_eq!(empty["progress"]["turn"], Value::Null);
        assert_eq!(empty["progress"]["background"], json!([]));
        live.update_progress(|p| {
            p.turn = Some(crate::progress::Turn {
                started_at: Utc::now(),
                by: "user",
                reason: None,
                step: Some("Leyendo x".into()),
                last_signal_at: Utc::now(),
            });
            true
        });
        let body = f.conversation().await;
        assert_eq!(body["progress"]["turn"]["step"], "Leyendo x");
        assert_eq!(body["progress"]["turn"]["by"], "user");
    }

    #[test]
    fn activity_names_what_the_tool_does() {
        let hook = |tool: &str, input: Value| json!({ "tool_name": tool, "tool_input": input });
        assert_eq!(
            activity_of(&hook("Grep", json!({ "pattern": "fn main" }))).as_deref(),
            Some("Buscando fn main")
        );
        assert_eq!(
            activity_of(&hook("Glob", json!({ "pattern": "*.rs" }))).as_deref(),
            Some("Buscando *.rs")
        );
        let long = "x".repeat(60);
        assert_eq!(
            activity_of(&hook("Bash", json!({ "command": long }))).unwrap(),
            "x".repeat(40)
        );
        assert_eq!(
            activity_of(&hook("Edit", json!({}))).as_deref(),
            Some("Edit")
        );
        assert_eq!(activity_of(&json!({})), None);
    }

    #[tokio::test]
    async fn a_permission_prompt_notification_sets_needs_terminal() {
        let f = Fixture::new().await;
        f.hook(json!({ "hook_event_name": "Notification", "notification_type": "idle_prompt" }))
            .await;
        assert_eq!(f.conversation().await["needs_terminal"], false);
        f.hook(
            json!({ "hook_event_name": "Notification", "notification_type": "permission_prompt" }),
        )
        .await;
        assert_eq!(f.conversation().await["needs_terminal"], true);
        f.hook(
            json!({ "hook_event_name": "PostToolUse", "tool_name": "Bash",
            "tool_input": { "command": "ls" } }),
        )
        .await;
        assert_eq!(f.conversation().await["needs_terminal"], false);
    }

    #[tokio::test]
    async fn entries_are_recorded_only_for_conversation_sessions() {
        let f = Fixture::new().await;
        f.app
            .store
            .create_session(&record("plain", false))
            .await
            .unwrap();
        let url = "/hooks/claude?task=@web&session=plain";
        for hook in [
            json!({ "hook_event_name": "UserPromptSubmit", "prompt": "hola" }),
            stop("respuesta"),
        ] {
            assert_eq!(f.post(url, hook).await.0, StatusCode::NO_CONTENT);
        }
        assert!(f.app.store.entries("plain").await.unwrap().is_empty());
        assert!(f.app.store.entries("conv").await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn entries_survive_reopening_the_store_on_the_same_file() {
        let config = config();
        std::fs::create_dir_all(&config.home).unwrap();
        let db = config.home.join("delilah.db");
        let app = AppState::new(Store::open(&db).await.unwrap(), config);
        app.store
            .create_project(&delilah_core::Project {
                name: "web".into(),
                path: "/w/web".into(),
                kind: delilah_core::ProjectKind::Repo,
                workflow: "project".into(),
                settings: Default::default(),
                preview_command: None,
            })
            .await
            .unwrap();
        app.store
            .create_session(&record("conv", true))
            .await
            .unwrap();
        let req = Request::post(HOOK)
            .header("content-type", "application/json")
            .body(Body::from(stop("sigo aquí").to_string()))
            .unwrap();
        let res = crate::api::router(app.clone()).oneshot(req).await.unwrap();
        assert_eq!(res.status(), StatusCode::NO_CONTENT);
        drop(app);

        let reopened = Store::open(&db).await.unwrap();
        let entries = reopened.entries("conv").await.unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].body["text"], "sigo aquí");
    }

    #[tokio::test]
    async fn a_card_keeps_its_call_time_and_later_polls_do_not_rescan() {
        let f = Fixture::new().await;
        let live = f.task_session().await;
        let path = f.transcript(&live, ask_transcript("toolu_1").as_bytes());
        add_card(&f, "task1", "ask-1", Some("toolu_1")).await;
        add_card(&f, "task1", "ask-2", Some("toolu_2")).await;
        let len = std::fs::metadata(&path).unwrap().len();
        let uri = format!("/api/v1/sessions/task1/conversation?cursor={len}");
        let body = f.get_of(&uri).await.1;
        let card = |body: &Value, ask: &str| {
            body["entries"]
                .as_array()
                .unwrap()
                .iter()
                .find(|e| e["ask"] == ask)
                .cloned()
                .unwrap()
        };
        assert_eq!(card(&body, "ask-1")["at"], "2025-02-01T10:00:00.000Z");
        let stored = f
            .app
            .store
            .card_entry("task1", "ask-1")
            .await
            .unwrap()
            .unwrap();
        assert_eq!(stored.body["tool_at"], "2025-02-01T10:00:00.000Z");
        // A file that mentions the ids elsewhere would be found by a rescan.
        let late = ask_transcript("toolu_2").replace("2025-02-01", "2030-01-01");
        std::fs::write(&path, late.as_bytes()).unwrap();
        let body = f.get_of(&uri).await.1;
        assert_eq!(card(&body, "ask-1")["at"], "2025-02-01T10:00:00.000Z");
        // The one not found is not looked for again while the file keeps its size...
        assert_ne!(card(&body, "ask-2")["at"], "2030-01-01T10:00:00.000Z");
        assert!(
            f.app
                .store
                .card_entry("task1", "ask-2")
                .await
                .unwrap()
                .unwrap()
                .body["tool_at"]
                .is_null()
        );
    }

    #[tokio::test]
    async fn a_line_over_the_cap_is_skipped_not_buffered() {
        let mut data = vec![b'x'; MAX_LINE + 10];
        data.extend_from_slice(b" toolu_1\n");
        data.extend_from_slice(b"ok toolu_1\n");
        let path = std::env::temp_dir().join(format!("delilah-long-{}", uuid::Uuid::new_v4()));
        std::fs::write(&path, &data).unwrap();
        let file = tokio::fs::File::open(&path).await.unwrap();
        let out = lines_mentioning(file, data.len() as u64, &["toolu_1"])
            .await
            .unwrap();
        assert_eq!(out, b"ok toolu_1\n");
    }

    /// A conversation session whose terminal is already gone: every write fails.
    async fn dead_terminal(f: &Fixture) -> Live {
        let mut cmd = CommandBuilder::new("true");
        cmd.args(["--version"]);
        let pty = delilah_agents::pty::PtySession::spawn(cmd, 80, 24, None).unwrap();
        let live = f
            .app
            .sessions
            .insert("conv", "@web", SessionKind::Claude, false, pty);
        for _ in 0..100 {
            if live.runtime.as_pty().unwrap().write(b"x").is_err() {
                break;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
        live
    }

    #[tokio::test]
    async fn a_prompt_hook_the_agent_made_up_resets_the_turn_state_and_records_nothing() {
        let f = Fixture::new().await;
        f.live.update_convo(|c| {
            c.activity = Some("Reading".into());
            c.needs_terminal = true;
        });
        let notification = json!({ "hook_event_name": "UserPromptSubmit",
            "prompt": "<task-notification>\n<task-id>b1</task-id>" });
        on_hook(
            &f.app,
            "conv",
            Some(&f.live),
            Signal::PromptSubmitted,
            &notification,
        )
        .await;
        assert!(f.app.store.entries("conv").await.unwrap().is_empty());
        f.live.update_convo(|c| c.needs_terminal = true);
        let hook = json!({ "hook_event_name": "UserPromptSubmit", "delilah_origin": "agent" });
        on_hook(
            &f.app,
            "conv",
            Some(&f.live),
            Signal::PromptSubmitted,
            &hook,
        )
        .await;
        assert_eq!(
            *f.live.convo.lock().unwrap(),
            crate::sessions::ConvoState::default()
        );
        assert!(f.app.store.entries("conv").await.unwrap().is_empty());
    }

    /// The fixture's session "conv" as a chat-mode one whose process just sleeps, working.
    fn stream_live(f: &Fixture) -> Live {
        let _ = f.live.runtime.kill();
        let mut cmd = tokio::process::Command::new("sleep");
        cmd.arg("30");
        let (session, _rx) = delilah_agents::stream::StreamSession::spawn(cmd).unwrap();
        let live = f.app.sessions.insert(
            "conv",
            "@web",
            SessionKind::Claude,
            false,
            std::sync::Arc::new(session),
        );
        live.set_idea(true);
        live.set_state(LiveState::Working);
        live
    }

    fn feed(live: &Live, event: delilah_agents::stream::StreamEvent) {
        live.update_progress(|p| crate::progress::apply(p, &event, Utc::now()));
    }

    fn background_started() -> delilah_agents::stream::StreamEvent {
        use delilah_agents::stream::{StreamEvent, TaskEvent, TaskKind};
        StreamEvent::Task(TaskEvent::Started {
            task_id: "b1".into(),
            tool_use_id: None,
            kind: TaskKind::Command,
            description: "sleep".into(),
            background: true,
        })
    }

    fn turn_init() -> delilah_agents::stream::StreamEvent {
        delilah_agents::stream::StreamEvent::Init {
            session_id: "x".into(),
            self_started: false,
        }
    }

    fn turn_result() -> delilah_agents::stream::StreamEvent {
        delilah_agents::stream::StreamEvent::TurnResult {
            subtype: "success".into(),
            is_error: false,
            result: None,
        }
    }

    async fn states(f: &Fixture) -> Vec<String> {
        f.app
            .store
            .entries("conv")
            .await
            .unwrap()
            .iter()
            .filter_map(|e| e.body["state"].as_str().map(str::to_string))
            .collect()
    }

    #[tokio::test]
    async fn messages_queued_during_a_turn_are_typed_when_its_stop_is_held() {
        let f = Fixture::new().await;
        let live = stream_live(&f);
        feed(&live, turn_init());
        feed(&live, background_started());
        let (status, _) = f.send("later").await;
        assert_eq!(status, StatusCode::CREATED);
        assert_eq!(states(&f).await, ["queued"], "a turn is running");

        feed(&live, turn_result());
        f.hook(stop("started a build")).await;
        assert!(live.has_held_stop());
        assert_eq!(
            states(&f).await,
            ["sent"],
            "not stranded behind the held Stop"
        );
        assert_eq!(live.state(), LiveState::Working);
    }

    #[tokio::test]
    async fn with_only_background_work_running_a_message_is_typed_now() {
        let f = Fixture::new().await;
        let live = stream_live(&f);
        feed(&live, background_started());
        assert!(live.progress().turn.is_none());
        let (status, _) = f.send("hola").await;
        assert_eq!(status, StatusCode::CREATED);
        assert_eq!(states(&f).await, ["sent"]);

        // A turn running: queued, as ever.
        feed(&live, turn_init());
        let (status, _) = f.send("otra").await;
        assert_eq!(status, StatusCode::CREATED);
        assert_eq!(states(&f).await, ["sent", "queued"]);
    }

    #[tokio::test]
    async fn an_interrupt_with_a_held_stop_applies_it_and_stops_the_rows() {
        let f = Fixture::new().await;
        let live = stream_live(&f);
        feed(&live, background_started());
        assert!(live.hold_stop_if_background(stop("x")));
        turn_interrupted(&f.app, &live).await;
        assert_eq!(live.state(), LiveState::Waiting);
        assert!(!live.has_held_stop(), "consumed, not left behind");
        assert!(!live.progress().has_background());
        assert_eq!(live.progress().background[0].state, "stopped");
        assert!(f.app.store.attention("conv").await.unwrap().is_some());
        let said = f.app.store.entries("conv").await.unwrap();
        assert!(said.iter().any(|e| e.body["text"] == "x"), "{said:?}");
    }

    #[tokio::test]
    async fn an_interrupt_with_background_but_no_held_stop_keeps_the_rows_and_asks_nothing() {
        let f = Fixture::new().await;
        let live = stream_live(&f);
        feed(&live, background_started());
        turn_interrupted(&f.app, &live).await;
        assert_eq!(live.state(), LiveState::Waiting);
        assert_eq!(live.progress().background[0].state, "running");
        assert!(f.app.store.attention("conv").await.unwrap().is_none());
    }

    #[tokio::test]
    async fn a_failed_typing_requeues_the_claimed_messages_and_drops_the_new_one() {
        let f = Fixture::new().await;
        let queued = json!({ "text": "earlier", "state": "queued", "from": "view" });
        f.app
            .store
            .add_entry("conv", EntryKind::User, &queued)
            .await
            .unwrap();
        let live = dead_terminal(&f).await;
        assert!(
            live.runtime.as_pty().unwrap().write(b"x").is_err(),
            "the terminal must be dead"
        );
        let (status, _) = f.send("now").await;
        assert!(!status.is_success(), "{status}");
        let entries = f.app.store.entries("conv").await.unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].body["text"], "earlier");
        assert_eq!(entries[0].body["state"], "queued");
        // The same for a flush of the queue.
        flush_queue(&f.app, &live).await;
        let entries = f.app.store.entries("conv").await.unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].body["state"], "queued");
    }
}
