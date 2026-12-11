//! Shared SQLite core for the desktop app and the project-bound MCP process.
mod agents;
mod areas;
pub mod backups;
mod categories;
mod conversation;
mod flow;
mod goals;
pub use flow::FlowStage;
mod migrations;
mod operations;
mod search;
mod tasks;
mod transfer;
pub use agents::{
    heartbeat, AgentProfile, ACTIVE_SECONDS, ALIVE_SECONDS, PROFILE_COLORS, PROFILE_EYES,
    PROFILE_SHAPES,
};
use rusqlite::{params, Connection, OptionalExtension, Row, Transaction, TransactionBehavior};
use serde::{Deserialize, Serialize};
use std::{
    path::{Path, PathBuf},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use unicode_normalization::{char::is_combining_mark, UnicodeNormalization};

pub type Result<T> = std::result::Result<T, String>;
/// Latest database schema supported by this build, also advertised through MCP.
pub const SCHEMA_VERSION: i64 = 16;
/// In board order: Pendências, To do, Working, In review, then the Archive.
pub const STATUSES: [&str; 5] = ["backlog", "todo", "inProgress", "review", "done"];
const TASK_COLUMNS: &str = "t.id,t.project_id,t.title,t.details,t.category,t.assignee,t.status,t.position,t.agent_summary,t.repository_branch,t.commit_hash,t.pull_request_url,t.pull_request_number,t.created_at,t.updated_at,(SELECT COUNT(*) FROM task_checks c WHERE c.task_id=t.id),(SELECT COUNT(*) FROM task_checks c WHERE c.task_id=t.id AND c.is_complete=1),(SELECT COUNT(*) FROM task_messages m WHERE m.task_id=t.id),(SELECT COUNT(*) FROM task_documents d WHERE d.task_id=t.id),t.archived_at,t.goal_id,t.agent_profile_id,t.area,t.flow_stage_id";
fn sql<T>(r: rusqlite::Result<T>) -> Result<T> {
    r.map_err(|e| e.to_string())
}

fn retry_open_lock<T>(
    deadline: Instant,
    mut operation: impl FnMut() -> rusqlite::Result<T>,
) -> rusqlite::Result<T> {
    loop {
        match operation() {
            Err(rusqlite::Error::SqliteFailure(error, _))
                if error.code == rusqlite::ErrorCode::DatabaseBusy && Instant::now() < deadline =>
            {
                std::thread::sleep(Duration::from_millis(10));
            }
            result => return result,
        }
    }
}
pub fn now() -> f64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs_f64()
}
/// Fixed categories every new project starts with.
pub const DEFAULT_CATEGORIES: [&str; 12] = [
    "Feature",
    "Bug",
    "Tests",
    "Validation",
    "Investigation",
    "Documentation",
    "Infrastructure",
    "Migration",
    "Refactoring",
    "Interface",
    "Security",
    "Performance",
];
const DEFAULT_AREAS: [&str; 5] = ["Product", "Design", "Engineering", "Operations", "Research"];
/// Size of the project palette in the app.
pub const PROJECT_COLORS: i64 = 12;
/// Persisted project and workspace appearance symbols; keep in sync with `projectIcons` in the UI.
pub const PROJECT_ICONS: [&str; 18] = [
    "folder",
    "appWindow",
    "globe",
    "mobile",
    "terminal",
    "code",
    "database",
    "server",
    "bot",
    "route",
    "layers",
    "package",
    "briefcase",
    "users",
    "lightbulb",
    "flask",
    "compass",
    "book",
];
pub(crate) fn is_project_icon(icon: &str) -> bool {
    PROJECT_ICONS.contains(&icon)
}
pub fn id() -> String {
    uuid::Uuid::new_v4().to_string().to_uppercase()
}
/// The open workspace's database, or the one `TRAMA_DB` names.
pub fn default_database_path() -> Result<PathBuf> {
    crate::workspaces::active_path()
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub id: String,
    pub name: String,
    pub repository_path: Option<String>,
    /// Index into the app's project palette.
    pub color: i64,
    /// The project's notes folder (its vault), as an absolute path.
    pub documents_folder: Option<String>,
    /// A glyph from the app's project icon set; without one the project shows its initial.
    pub icon: Option<String>,
    pub created_at: f64,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    pub project_id: String,
    pub title: String,
    /// The briefing, in Markdown: what the agent receives.
    pub details: String,
    pub category: String,
    pub assignee: String,
    pub status: String,
    /// Order inside the task's column, ascending (0 is the top card).
    pub position: i64,
    pub agent_summary: Option<String>,
    pub repository_branch: Option<String>,
    pub commit_hash: Option<String>,
    pub pull_request_url: Option<String>,
    pub pull_request_number: Option<i64>,
    pub created_at: f64,
    pub updated_at: f64,
    /// When the task was done and went to the Archive; the database sets it as the task enters done
    /// and clears it as it leaves.
    pub archived_at: Option<f64>,
    /// The goal the task counts toward, in the same project.
    pub goal_id: Option<String>,
    /// The agent profile that has the task; with the agent and none, it is for any agent.
    pub agent_profile_id: Option<String>,
    /// The part of the project the task is about, such as Sidebar; none shows it under "No area".
    pub area: Option<String>,
    pub flow_stage_id: Option<String>,
    pub checks_total: i64,
    pub checks_done: i64,
    pub message_count: i64,
    pub document_count: i64,
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskInput {
    pub project_id: String,
    pub title: String,
    #[serde(default)]
    pub details: String,
    pub category: String,
    pub assignee: String,
    pub status: String,
    pub agent_summary: Option<String>,
    pub repository_branch: Option<String>,
    pub commit_hash: Option<String>,
    pub pull_request_url: Option<String>,
    pub pull_request_number: Option<i64>,
    #[serde(default)]
    pub goal_id: Option<String>,
    #[serde(default)]
    pub agent_profile_id: Option<String>,
    #[serde(default)]
    pub area: Option<String>,
}
/// A partial edit: omitted fields preserve the latest value; nullable delivery fields can be cleared.
#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskPatch {
    pub project_id: String,
    #[serde(default, deserialize_with = "nonnullable_patch")]
    pub title: Option<String>,
    #[serde(default, deserialize_with = "nonnullable_patch")]
    pub details: Option<String>,
    #[serde(default, deserialize_with = "nonnullable_patch")]
    pub category: Option<String>,
    #[serde(default, deserialize_with = "nonnullable_patch")]
    pub assignee: Option<String>,
    #[serde(default, deserialize_with = "nonnullable_patch")]
    pub status: Option<String>,
    #[serde(default, deserialize_with = "nullable_patch")]
    pub agent_summary: Option<Option<String>>,
    #[serde(default, deserialize_with = "nullable_patch")]
    pub repository_branch: Option<Option<String>>,
    #[serde(default, deserialize_with = "nullable_patch")]
    pub commit_hash: Option<Option<String>>,
    #[serde(default, deserialize_with = "nullable_patch")]
    pub pull_request_url: Option<Option<String>>,
    #[serde(default, deserialize_with = "nullable_patch")]
    pub pull_request_number: Option<Option<i64>>,
    #[serde(default, deserialize_with = "nullable_patch")]
    pub goal_id: Option<Option<String>>,
    #[serde(default, deserialize_with = "nullable_patch")]
    pub agent_profile_id: Option<Option<String>>,
    #[serde(default, deserialize_with = "nullable_patch")]
    pub area: Option<Option<String>>,
}
impl From<TaskInput> for TaskPatch {
    fn from(input: TaskInput) -> Self {
        Self {
            project_id: input.project_id,
            title: Some(input.title),
            details: Some(input.details),
            category: Some(input.category),
            assignee: Some(input.assignee),
            status: Some(input.status),
            goal_id: Some(input.goal_id),
            agent_profile_id: Some(input.agent_profile_id),
            area: Some(input.area),
            ..Default::default()
        }
    }
}
/// What a group of a project's tasks is for. Its progress is how many of them are done.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Goal {
    pub id: String,
    pub project_id: String,
    pub name: String,
    pub description: String,
    /// A day, `YYYY-MM-DD`.
    pub target_date: Option<String>,
    /// The release it belongs to, as typed, such as `0.4.1`.
    pub version: Option<String>,
    /// Its place in the project's list of goals, top first.
    pub position: i64,
    /// When the person concluded it; concluded goals leave the sidebar's list.
    pub completed_at: Option<f64>,
    pub created_at: f64,
    /// The order the person gave the areas of this version in the board; areas not listed follow.
    #[serde(default)]
    pub area_order: Vec<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Message {
    pub id: String,
    pub task_id: String,
    pub author: String,
    pub body: String,
    pub created_at: f64,
    /// The agent profile that wrote it; none for the person and for older agent messages.
    pub agent_profile_id: Option<String>,
}
/// A private note of the person on a task. The agent never reads or changes notes.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    pub id: String,
    pub task_id: String,
    pub body: String,
    pub created_at: f64,
}
/// Something that happened to a task, for its activity: `kind` is `created`, `status`,
/// `assignee`, `category`, `title`, `details`, `summary`, `branch`, `commit`, `pullRequest`,
/// `document`, `documentRemoved`, `goal`, `area` (none when the task left its area), `project` or `agentProfile` (the profile id, none for any agent), with the new value (the note's path for
/// documents, the goal's or project's name for those, none when the task left its goal). `actor` is absent for events recorded before the activity existed.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Event {
    pub id: String,
    pub task_id: String,
    pub actor: Option<String>,
    pub kind: String,
    pub value: Option<String>,
    pub created_at: f64,
    /// The agent profile that did it; none for the person and for older agent events.
    pub agent_profile_id: Option<String>,
}
/// A note of the project's notes folder attached to a task, by its path relative to that
/// folder. Only the path is kept, so the task always shows the file as it is now.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Document {
    pub task_id: String,
    pub path: String,
    pub actor: String,
    pub created_at: f64,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Check {
    pub id: String,
    pub task_id: String,
    pub title: String,
    pub is_complete: bool,
}
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Category {
    pub project_id: String,
    pub name: String,
    pub task_count: i64,
}
/// A part of the project, such as Sidebar or Agents, that tasks can be about.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Area {
    pub project_id: String,
    pub name: String,
    pub task_count: i64,
}
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryDeletion {
    pub moved: i64,
}
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub source: &'static str,
    pub database_path: String,
    pub projects: Vec<Project>,
    pub tasks: Vec<Task>,
    pub categories: Vec<Category>,
    pub areas: Vec<Area>,
    pub goals: Vec<Goal>,
    pub documents: Vec<Document>,
    pub agent_profiles: Vec<AgentProfile>,
    pub flow_stages: Vec<FlowStage>,
}
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskDetails {
    pub task: Task,
    pub messages: Vec<Message>,
    pub checks: Vec<Check>,
    pub notes: Vec<Note>,
    pub events: Vec<Event>,
    pub documents: Vec<Document>,
}
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResult {
    pub id: String,
    pub kind: &'static str,
    pub project_id: String,
    pub task_id: String,
    pub title: String,
    pub excerpt: String,
}

pub struct Store {
    pub db: Connection,
    path: PathBuf,
    /// The agent profile this connection writes as: the MCP session's, none in the app.
    profile: std::cell::RefCell<Option<String>>,
}
impl Store {
    pub fn open(path: &Path) -> Result<Self> {
        if path != Path::new(":memory:") {
            crate::workspaces::check_database_path(path)?;
            if let Some(parent) = path.parent().filter(|p| !p.as_os_str().is_empty()) {
                std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
        }
        let db = sql(Connection::open(path))?;
        // Closing even a rejected connection can checkpoint a newer database's WAL.
        sql(db.set_db_config(
            rusqlite::config::DbConfig::SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE,
            true,
        ))?;
        let timeout = Duration::from_secs(5);
        // Startup lock upgrades can return BUSY without invoking SQLite's busy handler.
        let deadline = Instant::now() + timeout;
        sql(db.busy_timeout(Duration::from_millis(50)))?;
        // Refuse a newer file before even changing its journal mode.
        let version = migrations::validate_version(sql(retry_open_lock(deadline, || {
            migrations::read_version(&db)
        }))?)?;
        sql(db.execute_batch("PRAGMA foreign_keys=ON;"))?;
        sql(retry_open_lock(deadline, || {
            db.execute_batch("PRAGMA journal_mode=WAL;")
        }))?;
        if version < SCHEMA_VERSION {
            // One immediate transaction for every step: a window and an agent opening an old
            // database together must not both migrate it.
            let tx = sql(retry_open_lock(deadline, || {
                Transaction::new_unchecked(&db, TransactionBehavior::Immediate)
            }))?;
            sql(db.busy_timeout(timeout))?;
            let version = migrations::check_version(&tx)?;
            if version < SCHEMA_VERSION && path != Path::new(":memory:") {
                let has_tables: bool = sql(tx.query_row(
                    "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE type='table')",
                    [],
                    |r| r.get(0),
                ))?;
                if has_tables {
                    backups::create(path, version)?;
                }
            }
            migrations::migrate(&tx)?;
            sql(tx.commit())?;
        } else {
            sql(db.busy_timeout(timeout))?;
        }
        sql(db.set_db_config(
            rusqlite::config::DbConfig::SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE,
            false,
        ))?;
        Ok(Self {
            db,
            path: path.into(),
            profile: Default::default(),
        })
    }
    /// Prevent an older long-lived agent from using a database migrated by a newer app.
    pub fn check_supported_schema(&self) -> Result<()> {
        let version: i64 = sql(self
            .db
            .query_row("PRAGMA user_version", [], |row| row.get(0)))?;
        if version > SCHEMA_VERSION {
            return Err("O Trama foi atualizado. Reinicie esta sessão do agente.".into());
        }
        Ok(())
    }
    pub fn open_default() -> Result<Self> {
        Self::open(&default_database_path()?)
    }
    pub fn projects(&self) -> Result<Vec<Project>> {
        let mut stmt = sql(self.db.prepare(
            "SELECT id,name,repository_path,color,documents_folder,icon,created_at FROM projects ORDER BY name COLLATE NOCASE",
        ))?;
        let result = sql(stmt
            .query_map([], |r| {
                Ok(Project {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    repository_path: r.get(2)?,
                    color: r.get(3)?,
                    documents_folder: r.get(4)?,
                    icon: r.get(5)?,
                    created_at: r.get(6)?,
                })
            })
            .map_err(|e| e.to_string())?
            .collect());
        result
    }
    pub fn project(&self, id: &str) -> Result<Project> {
        self.projects()?
            .into_iter()
            .find(|p| p.id.eq_ignore_ascii_case(id))
            .ok_or_else(|| "The project doesn't exist or isn't available.".into())
    }
    /// Creates or updates a project. A new project without a color takes the least used one.
    /// `documents_folder` must already be a canonical folder path. `icon` is left alone when
    /// absent and cleared when `Some(None)`.
    pub fn save_project(
        &self,
        project_id: Option<&str>,
        name: &str,
        repository_path: Option<String>,
        color: Option<i64>,
        documents_folder: Option<String>,
        icon: Option<Option<String>>,
    ) -> Result<Project> {
        let name = name.trim();
        if name.is_empty() {
            return Err("The project needs a name.".into());
        }
        if color.is_some_and(|c| !(0..PROJECT_COLORS).contains(&c)) {
            return Err("Invalid project color.".into());
        }
        if icon
            .as_ref()
            .and_then(Option::as_ref)
            .is_some_and(|i| !is_project_icon(i))
        {
            return Err("Invalid project icon.".into());
        }
        self.write(|| {
            if let Some(project_id) = project_id {
                let mut p = self.project(project_id)?;
                p.name = name.into();
                p.repository_path = repository_path;
                p.color = color.unwrap_or(p.color);
                p.documents_folder = documents_folder;
                if let Some(icon) = icon {
                    p.icon = icon;
                }
                sql(self.db.execute(
                    "UPDATE projects SET name=?,repository_path=?,color=?,documents_folder=?,icon=? WHERE id=?",
                    params![p.name, p.repository_path, p.color, p.documents_folder, p.icon, p.id],
                ))?;
                return Ok(p);
            }
            let color = match color {
                Some(color) => color,
                None => {
                    let mut used = [0; PROJECT_COLORS as usize];
                    for p in self.projects()? {
                        used[p.color as usize] += 1;
                    }
                    (0..PROJECT_COLORS)
                        .min_by_key(|&c| used[c as usize])
                        .unwrap_or(0)
                }
            };
            let project = Project {
                id: id(),
                name: name.into(),
                repository_path,
                color,
                documents_folder,
                icon: icon.flatten(),
                created_at: now(),
            };
            sql(self.db.execute(
                "INSERT INTO projects(id,name,repository_path,color,documents_folder,icon,created_at) VALUES(?,?,?,?,?,?,?)",
                params![
                    project.id,
                    project.name,
                    project.repository_path,
                    project.color,
                    project.documents_folder,
                    project.icon,
                    project.created_at
                ],
            ))?;
            for name in DEFAULT_CATEGORIES {
                self.remember_category(&project.id, name)?;
            }
            for name in DEFAULT_AREAS {
                self.remember_area(&project.id, name)?;
            }
            self.seed_flow_stages(&project.id)?;
            Ok(project)
        })
    }
    pub fn task_details(&self, task_id: &str, project_id: &str) -> Result<TaskDetails> {
        Ok(TaskDetails {
            task: self.task(task_id, project_id)?,
            messages: self.messages(task_id, project_id)?,
            checks: self.checks(task_id, project_id)?,
            notes: self.notes(task_id, project_id)?,
            events: self.events(task_id, project_id)?,
            documents: self.documents(Some((task_id, project_id)))?,
        })
    }
    pub(crate) fn snapshot_version(&self) -> Result<(i64, u64, i64)> {
        let version = sql(self
            .db
            .query_row("PRAGMA data_version", [], |row| row.get(0)))?;
        let idle = sql(self.db.query_row(
            "SELECT COUNT(*) FROM agent_profiles WHERE ended_at IS NULL AND active_at < ?1",
            [now() - agents::ACTIVE_SECONDS],
            |row| row.get(0),
        ))?;
        Ok((version, self.db.total_changes(), idle))
    }
    pub fn snapshot(&self) -> Result<Snapshot> {
        Ok(Snapshot {
            source: "database",
            database_path: self.path.display().to_string(),
            projects: self.projects()?,
            tasks: self.tasks(None)?,
            categories: self.categories()?,
            areas: self.areas()?,
            goals: self.goals(None)?,
            documents: self.documents(None)?,
            agent_profiles: self.agent_profiles()?,
            flow_stages: self.flow_stages(None)?,
        })
    }
}
impl From<&Task> for TaskInput {
    fn from(t: &Task) -> Self {
        Self {
            project_id: t.project_id.clone(),
            title: t.title.clone(),
            details: t.details.clone(),
            category: t.category.clone(),
            assignee: t.assignee.clone(),
            status: t.status.clone(),
            agent_summary: t.agent_summary.clone(),
            repository_branch: t.repository_branch.clone(),
            commit_hash: t.commit_hash.clone(),
            pull_request_url: t.pull_request_url.clone(),
            pull_request_number: t.pull_request_number,
            goal_id: t.goal_id.clone(),
            agent_profile_id: t.agent_profile_id.clone(),
            area: t.area.clone(),
        }
    }
}
fn validate_actor(actor: &str) -> Result<()> {
    if ["user", "agent"].contains(&actor) {
        Ok(())
    } else {
        Err("Invalid author.".into())
    }
}
pub fn validate_status(status: &str) -> Result<()> {
    if STATUSES.contains(&status) {
        Ok(())
    } else if ["preparing", "reserved"].contains(&status) {
        Err(format!(
            "The status `{status}` no longer exists; use `backlog`, the column for ideas and work not yet prioritized."
        ))
    } else {
        Err("Unknown status.".into())
    }
}
fn map_task(r: &Row) -> rusqlite::Result<Task> {
    Ok(Task {
        id: r.get(0)?,
        project_id: r.get(1)?,
        title: r.get(2)?,
        details: r.get(3)?,
        category: r.get(4)?,
        assignee: r.get(5)?,
        status: r.get(6)?,
        position: r.get(7)?,
        agent_summary: r.get(8)?,
        repository_branch: r.get(9)?,
        commit_hash: r.get(10)?,
        pull_request_url: r.get(11)?,
        pull_request_number: r.get(12)?,
        created_at: r.get(13)?,
        updated_at: r.get(14)?,
        checks_total: r.get(15)?,
        checks_done: r.get(16)?,
        message_count: r.get(17)?,
        document_count: r.get(18)?,
        archived_at: r.get(19)?,
        goal_id: r.get(20)?,
        agent_profile_id: r.get(21)?,
        area: r.get(22)?,
        flow_stage_id: r.get(23)?,
    })
}
pub(crate) fn fold(text: &str) -> String {
    text.nfkd()
        .filter(|c| !is_combining_mark(*c))
        .flat_map(char::to_lowercase)
        .collect()
}
fn excerpt(text: &str, needle: &str) -> String {
    let chars: Vec<char> = text.trim().chars().collect();
    if chars.len() <= 140 {
        return text.trim().into();
    };
    let folded = fold(text);
    let offset = folded
        .find(needle)
        .map(|i| folded[..i].chars().count())
        .unwrap_or(0);
    let start = offset.saturating_sub(48).min(chars.len());
    let end = (start + 112).min(chars.len());
    format!(
        "{}{}{}",
        if start > 0 { "…" } else { "" },
        chars[start..end].iter().collect::<String>(),
        if end < chars.len() { "…" } else { "" }
    )
}

fn nullable_patch<'de, D, T>(deserializer: D) -> std::result::Result<Option<Option<T>>, D::Error>
where
    D: serde::Deserializer<'de>,
    T: Deserialize<'de>,
{
    Option::<T>::deserialize(deserializer).map(Some)
}

fn nonnullable_patch<'de, D, T>(deserializer: D) -> std::result::Result<Option<T>, D::Error>
where
    D: serde::Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}
