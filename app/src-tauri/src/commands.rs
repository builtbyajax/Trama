//! The app's operations, called by the Tauri window and by the browser preview's bridge.
use crate::{
    documents, git,
    store::{self, Store},
    workspaces,
};
use serde_json::{json, Value};
use std::{path::PathBuf, sync::Mutex};

#[derive(Default)]
struct SnapshotReader {
    generation: u64,
    workspace: Option<(PathBuf, Store)>,
}

impl SnapshotReader {
    fn poll(&mut self, path: PathBuf, known: Option<&str>) -> store::Result<Value> {
        if !self
            .workspace
            .as_ref()
            .is_some_and(|(open, _)| open == &path)
        {
            self.workspace = Some((path.clone(), Store::open(&path)?));
            self.generation += 1;
        }
        let (_, store) = self.workspace.as_ref().expect("workspace opened above");
        store.check_supported_schema()?;
        store.end_stale_sessions()?;
        let (data, local, idle) = store.snapshot_version()?;
        let version = format!("{}:{data}:{local}:{idle}", self.generation);
        let snapshot = if known == Some(&version) {
            None
        } else {
            Some(store.snapshot()?)
        };
        Ok(json!({"version": version, "snapshot": snapshot}))
    }
}

static SNAPSHOT_READER: Mutex<SnapshotReader> = Mutex::new(SnapshotReader {
    generation: 0,
    workspace: None,
});

fn snapshot_reader() -> std::sync::MutexGuard<'static, SnapshotReader> {
    SNAPSHOT_READER
        .lock()
        .unwrap_or_else(|error| error.into_inner())
}
fn text<'a>(args: &'a Value, name: &str) -> store::Result<&'a str> {
    args[name]
        .as_str()
        .ok_or_else(|| format!("Missing argument: {name}"))
}
fn names(args: &Value) -> store::Result<Vec<&str>> {
    args["names"]
        .as_array()
        .filter(|names| !names.is_empty())
        .ok_or("Choose at least one item.")?
        .iter()
        .map(|name| name.as_str().ok_or_else(|| "Invalid name.".into()))
        .collect()
}
fn encoded<T: serde::Serialize>(value: store::Result<T>) -> store::Result<Value> {
    serde_json::to_value(value?).map_err(|e| e.to_string())
}
pub fn execute(command: &str, args: Value) -> store::Result<Value> {
    // Workspace commands come before opening the database: they choose which one that is.
    let workspace = || text(&args, "path");
    // Keep workspace changes and their reader in sync, including closing a file before deletion.
    let mut reader = matches!(
        command,
        "poll_snapshot"
            | "open_workspace"
            | "create_workspace"
            | "switch_workspace"
            | "remove_workspace"
            | "delete_workspace"
    )
    .then(snapshot_reader);
    if command == "poll_snapshot" {
        return reader
            .as_mut()
            .expect("reader acquired above")
            .poll(store::default_database_path()?, args["version"].as_str());
    }
    if let Some(reader) = &mut reader {
        reader.workspace = None;
    }
    match command {
        "list_workspaces" => return encoded(Ok(workspaces::list())),
        "dismiss_organized" => return encoded(workspaces::dismiss_organized()),
        "keep_awake" => return encoded(Ok(workspaces::keep_awake())),
        "set_keep_awake" => return encoded(workspaces::set_keep_awake(text(&args, "mode")?)),
        // The MCP server ships next to the app's executable, so Preferences can show the command.
        "agent_path" => {
            return encoded(
                std::env::current_exe()
                    .map(|exe| {
                        exe.with_file_name(crate::process::agent_executable())
                            .to_string_lossy()
                            .into_owned()
                    })
                    .map_err(|e| e.to_string()),
            );
        }
        "create_workspace" => {
            return encoded(workspaces::create(
                text(&args, "name")?,
                args["color"].as_i64(),
                args["icon"].as_str(),
            ))
        }
        "open_workspace" => return encoded(workspaces::open(workspace()?, args["name"].as_str())),
        "switch_workspace" => return encoded(workspaces::switch(workspace()?)),
        "edit_workspace" => {
            return encoded(workspaces::edit(
                workspace()?,
                text(&args, "name")?,
                args["color"].as_i64(),
                args["icon"].as_str(),
            ))
        }
        "remove_workspace" => return encoded(workspaces::remove(workspace()?)),
        "delete_workspace" => return encoded(workspaces::delete(workspace()?)),
        #[cfg(feature = "dev-bridge")]
        "choose_file" => {
            return encoded(choose_file(args["title"].as_str().unwrap_or("Choose file")))
        }
        _ => {}
    }
    let store = Store::open_default()?;
    let project = || text(&args, "projectId");
    let task = || text(&args, "taskId");
    let path = || {
        store
            .project(project()?)?
            .repository_path
            .map(std::path::PathBuf::from)
            .ok_or_else(|| "Connect a repository to see the Git history.".to_string())
    };
    match command {
        "load_snapshot" => {
            // A session whose process died without closing is offline: end it before showing it.
            store.end_stale_sessions()?;
            encoded(store.snapshot())
        }
        "edit_agent_profile" => encoded(store.edit_agent_profile(
            text(&args, "profileId")?,
            args["name"].as_str(),
            args["color"].as_i64().ok_or("Missing argument: color")?,
            text(&args, "shape")?,
            text(&args, "eyes")?,
        )),
        "delete_agent_profile" => encoded(store.delete_agent_profile(text(&args, "profileId")?)),
        "save_project" => {
            let folder = match args["documentsFolder"]
                .as_str()
                .filter(|f| !f.trim().is_empty())
            {
                Some(folder) => Some(documents::canonical_root(folder)?.display().to_string()),
                None => None,
            };
            encoded(store.save_project(
                args["projectId"].as_str(),
                text(&args, "name")?,
                args["repositoryPath"].as_str().map(String::from),
                args["color"].as_i64(),
                folder,
                args.get("icon").map(|icon| icon.as_str().map(String::from)),
            ))
        }
        "delete_project" => encoded(store.delete_project(project()?)),
        "move_project" => {
            encoded(store.move_project_to(project()?, std::path::Path::new(workspace()?)))
        }
        "save_task" => {
            let input: store::TaskInput =
                serde_json::from_value(args["input"].clone()).map_err(|e| e.to_string())?;
            if let Some(branch) = input.repository_branch.as_deref().filter(|b| !b.is_empty()) {
                let project = store.project(&input.project_id)?;
                git::require_local_branch(project.repository_path.as_deref(), branch)?;
            }
            encoded(store.save_task(args["taskId"].as_str(), input))
        }
        "edit_task" => {
            let patch: store::TaskPatch =
                serde_json::from_value(args["input"].clone()).map_err(|e| e.to_string())?;
            if let Some(branch) = patch
                .repository_branch
                .clone()
                .flatten()
                .filter(|b| !b.is_empty())
            {
                let project = store.project(&patch.project_id)?;
                git::require_local_branch(project.repository_path.as_deref(), &branch)?;
            }
            encoded(store.edit_task(task()?, patch))
        }
        "save_flow_stage" => encoded(store.save_flow_stage(
            project()?,
            args["stageId"].as_str(),
            text(&args, "name")?,
            text(&args, "status")?,
        )),
        "move_flow_stage" => encoded(store.move_flow_stage(
            project()?,
            text(&args, "stageId")?,
            args["afterId"].as_str(),
        )),
        "delete_flow_stage" => {
            encoded(store.delete_flow_stage(project()?, text(&args, "stageId")?))
        }
        "move_flow_task" => encoded(store.move_flow_task(
            task()?,
            project()?,
            text(&args, "stageId")?,
            args["afterId"].as_str(),
            "user",
        )),
        "move_task" => encoded(store.move_task(
            task()?,
            project()?,
            text(&args, "status")?,
            args["afterId"].as_str(),
        )),
        "create_category" => encoded(store.create_category(project()?, text(&args, "name")?)),
        "delete_category" => encoded(store.delete_category(
            project()?,
            text(&args, "name")?,
            args["replacement"].as_str(),
        )),
        "delete_categories" => encoded(store.delete_categories(
            project()?,
            &names(&args)?,
            args["replacement"].as_str(),
        )),
        "create_area" => encoded(store.create_area(project()?, text(&args, "name")?)),
        "delete_areas" => encoded(store.delete_areas(project()?, &names(&args)?, "user")),
        "save_goal" => encoded(store.save_goal(
            args["goalId"].as_str(),
            project()?,
            text(&args, "name")?,
            args["description"].as_str().unwrap_or(""),
            args["targetDate"].as_str(),
            args["version"].as_str(),
        )),
        "complete_goal" => encoded(
            store.complete_goal(
                text(&args, "goalId")?,
                project()?,
                args["completed"]
                    .as_bool()
                    .ok_or("Missing argument: completed")?,
            ),
        ),
        "delete_goal" => encoded(store.delete_goal(text(&args, "goalId")?, project()?)),
        "delete_task" => encoded(store.delete_task(task()?, project()?)),
        "task_details" => encoded(store.task_details(task()?, project()?)),
        "handoff_events" => {
            encoded(store.handoff_events(args["since"].as_f64().ok_or("Missing argument: since")?))
        }
        "add_note" => encoded(store.add_note(task()?, project()?, text(&args, "body")?)),
        "delete_note" => encoded(store.delete_note(text(&args, "noteId")?, task()?, project()?)),
        "list_documents" => encoded(documents::list(&store.documents_root(project()?)?)),
        "search_documents" => encoded(documents::search(
            &store.documents_root(project()?)?,
            text(&args, "query")?,
        )),
        "read_document" => encoded(documents::read(
            &store.documents_root(project()?)?,
            text(&args, "path")?,
        )),
        "write_document" => encoded(documents::write(
            &store.documents_root(project()?)?,
            text(&args, "path")?,
            text(&args, "text")?,
            text(&args, "version")?,
        )),
        "create_document" => encoded(documents::create_note(
            &store.documents_root(project()?)?,
            text(&args, "path")?,
        )),
        "create_document_folder" => encoded(documents::create_folder(
            &store.documents_root(project()?)?,
            text(&args, "path")?,
        )),
        "rename_document" => {
            encoded(store.rename_document(project()?, text(&args, "path")?, text(&args, "name")?))
        }
        "move_document" => encoded(store.move_document(
            project()?,
            text(&args, "path")?,
            args["folder"].as_str().ok_or("Missing folder.")?,
        )),
        "trash_document" => encoded(documents::trash(
            &store.documents_root(project()?)?,
            text(&args, "path")?,
        )),
        "document_image" => encoded(documents::image(
            &store.documents_root(project()?)?,
            text(&args, "path")?,
        )),
        #[cfg(feature = "dev-bridge")]
        "choose_directory" => encoded(choose_directory(
            args["title"].as_str().unwrap_or("Choose folder"),
            args["defaultPath"].as_str(),
        )),
        "attach_document" => {
            encoded(store.attach_document(task()?, project()?, text(&args, "path")?, "user"))
        }
        "detach_document" => {
            encoded(store.detach_document(task()?, project()?, text(&args, "path")?, "user"))
        }
        "search_tasks" => encoded(store.search(text(&args, "query")?)),
        "search_workspace" => encoded(store.search_workspace(text(&args, "query")?)),
        "list_branches" => encoded(git::local_branches(&path()?)),
        "git_snapshot" => encoded(git::history(&path()?, 100)),
        "git_commit_details" => encoded(git::commit_details(&path()?, text(&args, "commitId")?)),
        "git_working_diff" => encoded(git::working_diff(&path()?)),
        "git_diff_context" => {
            let line_number = |key: &str| {
                args[key]
                    .as_u64()
                    .and_then(|number| usize::try_from(number).ok())
                    .ok_or_else(|| "Invalid diff context.".to_string())
            };
            encoded(git::diff_context(
                &path()?,
                text(&args, "blob")?,
                line_number("start")?,
                line_number("count")?,
            ))
        }
        "git_range_diff" => encoded(git::range_diff(
            &path()?,
            text(&args, "base")?,
            text(&args, "head")?,
        )),
        "list_pull_requests" => {
            Ok(serde_json::to_value(git::pull_requests(&path()?)).map_err(|e| e.to_string())?)
        }
        "validate_repository" => {
            git::snapshot(std::path::Path::new(text(&args, "path")?), 1)?;
            Ok(json!(null))
        }
        _ => Err("Unknown command.".into()),
    }
}

/// The development bridge opens the native folder picker for the browser preview.
#[cfg(all(feature = "dev-bridge", windows))]
fn choose_directory(title: &str, default: Option<&str>) -> store::Result<Option<String>> {
    let mut dialog = rfd::FileDialog::new().set_title(title);
    if let Some(path) = default.filter(|path| std::path::Path::new(path).is_dir()) {
        dialog = dialog.set_directory(path);
    }
    Ok(dialog
        .pick_folder()
        .map(|path| path.to_string_lossy().into_owned()))
}

#[cfg(all(feature = "dev-bridge", target_os = "macos"))]
fn choose_directory(title: &str, default: Option<&str>) -> store::Result<Option<String>> {
    let quote = |s: &str| s.replace('\\', "\\\\").replace('"', "\\\"");
    let location = default
        .filter(|d| std::path::Path::new(d).is_dir())
        .map(|d| format!(" default location (POSIX file \"{}\")", quote(d)))
        .unwrap_or_default();
    let script = format!(
        "POSIX path of (choose folder with prompt \"{}\"{location})",
        quote(title)
    );
    let output = std::process::Command::new("osascript")
        .args(["-e", &script])
        .output()
        .map_err(|e| e.to_string())?;
    if !output.status.success() {
        // Cancelling the dialog (error -128) chooses nothing.
        return Ok(None);
    }
    let path = String::from_utf8_lossy(&output.stdout).trim().to_string();
    Ok((!path.is_empty()).then(|| path.trim_end_matches('/').to_string()))
}

#[cfg(all(feature = "dev-bridge", not(any(windows, target_os = "macos"))))]
fn choose_directory(_: &str, _: Option<&str>) -> store::Result<Option<String>> {
    Err("The browser's folder picker is unavailable on this platform.".into())
}

/// The development bridge opens the native workspace file picker for the browser preview.
#[cfg(all(feature = "dev-bridge", windows))]
fn choose_file(title: &str) -> store::Result<Option<String>> {
    Ok(rfd::FileDialog::new()
        .set_title(title)
        .add_filter("Trama", &["sqlite", "db"])
        .pick_file()
        .map(|path| path.to_string_lossy().into_owned()))
}

#[cfg(all(feature = "dev-bridge", target_os = "macos"))]
fn choose_file(title: &str) -> store::Result<Option<String>> {
    let script = format!(
        "POSIX path of (choose file with prompt \"{}\" of type {{\"sqlite\", \"db\"}})",
        title.replace('\\', "\\\\").replace('"', "\\\"")
    );
    let output = std::process::Command::new("osascript")
        .args(["-e", &script])
        .output()
        .map_err(|e| e.to_string())?;
    let path = String::from_utf8_lossy(&output.stdout).trim().to_string();
    Ok((output.status.success() && !path.is_empty()).then_some(path))
}

#[cfg(all(feature = "dev-bridge", not(any(windows, target_os = "macos"))))]
fn choose_file(_: &str) -> store::Result<Option<String>> {
    Err("The browser's file picker is unavailable on this platform.".into())
}

#[cfg(test)]
mod snapshot_reader_tests {
    use super::*;

    #[test]
    fn polls_without_writing_and_notices_another_connection_commit() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("workspace.sqlite");
        let writer = Store::open(&path).unwrap();
        let mut reader = SnapshotReader::default();
        let first = reader.poll(path.clone(), None).unwrap();
        let version = first["version"].as_str();
        writer.db.execute_batch("BEGIN IMMEDIATE").unwrap();
        let unchanged = reader.poll(path.clone(), version).unwrap();
        assert!(unchanged["snapshot"].is_null());
        let opened = Store::open(&path).unwrap();
        assert!(opened.snapshot().unwrap().projects.is_empty());
        writer.db.execute_batch(
            "INSERT INTO projects (id, name, created_at) VALUES ('new', 'New project', 0); COMMIT;",
        ).unwrap();
        let updated = reader.poll(path, version).unwrap();
        assert_ne!(updated["version"], first["version"]);
        assert_eq!(updated["snapshot"]["projects"][0]["name"], "New project");
    }
}
