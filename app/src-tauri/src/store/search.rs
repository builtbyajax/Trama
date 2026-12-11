//! Desktop search, including private annotations. Agent search has its own public scope.
use super::*;
use crate::documents;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSearchResult {
    kind: &'static str,
    id: String,
    project_id: String,
    task_id: Option<String>,
    title: String,
    excerpt: String,
}

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSearch {
    results: Vec<WorkspaceSearchResult>,
    notes_unavailable: bool,
}

impl Store {
    pub fn search_workspace(&self, query: &str) -> Result<WorkspaceSearch> {
        let needle = fold(query.trim());
        let mut search = WorkspaceSearch::default();
        if needle.is_empty() {
            return Ok(search);
        }
        let mut add = |kind, id: String, project_id, task_id, title: String, text: &str| {
            let body_matches = fold(text).contains(&needle);
            if body_matches || fold(&title).contains(&needle) {
                search.results.push(WorkspaceSearchResult {
                    kind,
                    id,
                    project_id,
                    task_id,
                    title,
                    excerpt: if body_matches {
                        excerpt(text, &needle)
                    } else {
                        String::new()
                    },
                });
            }
        };
        let projects = self.projects()?;
        for project in &projects {
            add(
                "project",
                project.id.clone(),
                project.id.clone(),
                None,
                project.name.clone(),
                "",
            );
        }
        for goal in self.goals(None)? {
            let context = [
                goal.version.as_deref().unwrap_or_default(),
                &goal.description,
            ]
            .join("\n");
            add("goal", goal.id, goal.project_id, None, goal.name, &context);
        }
        for task in self.tasks(None)? {
            let context = [
                task.details.as_str(),
                task.agent_summary.as_deref().unwrap_or_default(),
                &task.category,
                task.area.as_deref().unwrap_or_default(),
            ]
            .join("\n");
            add("task", task.id, task.project_id, None, task.title, &context);
        }

        let mut statement = sql(self.db.prepare(
            "SELECT kind, item.id, t.project_id, t.id, t.title, item.body FROM (
                SELECT 'annotation' AS kind, id, task_id, body, created_at FROM task_notes
                UNION ALL
                SELECT 'message', id, task_id, body, created_at FROM task_messages
            ) item JOIN tasks t ON t.id = item.task_id ORDER BY item.created_at DESC, item.id",
        ))?;
        let mut rows = sql(statement.query([]))?;
        while let Some(row) = sql(rows.next())? {
            let body: String = sql(row.get(5))?;
            if fold(&body).contains(&needle) {
                search.results.push(WorkspaceSearchResult {
                    kind: if sql(row.get::<_, String>(0))? == "annotation" {
                        "annotation"
                    } else {
                        "message"
                    },
                    id: sql(row.get(1))?,
                    project_id: sql(row.get(2))?,
                    task_id: Some(sql(row.get(3))?),
                    title: sql(row.get(4))?,
                    excerpt: excerpt(&body, &needle),
                });
            }
        }

        for project in projects {
            let Some(folder) = project.documents_folder else {
                continue;
            };
            match documents::canonical_root(&folder)
                .and_then(|root| documents::search_notes(&root, &needle, true))
            {
                Ok(hits) => {
                    search
                        .results
                        .extend(hits.into_iter().map(|hit| WorkspaceSearchResult {
                            kind: "document",
                            title: hit.path.rsplit('/').next().unwrap_or(&hit.path).to_owned(),
                            id: hit.path,
                            project_id: project.id.clone(),
                            task_id: None,
                            excerpt: hit.excerpt,
                        }))
                }
                Err(_) => search.notes_unavailable = true,
            }
        }
        search.results.sort_by_cached_key(|item| {
            if item.task_id.is_some() {
                return 3;
            }
            let title = fold(&item.title);
            let name = if item.kind == "document" {
                title
                    .rsplit_once('.')
                    .map_or(title.as_str(), |(name, _)| name)
            } else {
                title.as_str()
            };
            if name == needle {
                0
            } else if name.starts_with(&needle) {
                1
            } else if name.contains(&needle) {
                2
            } else {
                3
            }
        });
        Ok(search)
    }

    pub fn search(&self, query: &str) -> Result<Vec<SearchResult>> {
        let needle = fold(query.trim());
        if needle.is_empty() {
            return Ok(vec![]);
        }
        let projects = self.projects()?;
        let tasks = self.tasks(None)?;
        let mut notes = std::collections::HashMap::<String, String>::new();
        {
            let mut stmt = sql(self
                .db
                .prepare("SELECT task_id,body FROM task_notes ORDER BY created_at,rowid"))?;
            let rows = sql(stmt
                .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
                .and_then(|rows| rows.collect::<rusqlite::Result<Vec<_>>>()))?;
            for (task, body) in rows {
                let text = notes.entry(task).or_default();
                if !text.is_empty() {
                    text.push('\n');
                }
                text.push_str(&body);
            }
        }
        let mut results = vec![];
        for task in &tasks {
            let prefix = projects
                .iter()
                .find(|p| p.id == task.project_id)
                .map(|p| format!("{} · ", p.name))
                .unwrap_or_default();
            let task_notes = notes.get(&task.id).map_or("", String::as_str);
            let notes_only =
                !fold(&task.title).contains(&needle) && !fold(&task.details).contains(&needle);
            if !notes_only || fold(task_notes).contains(&needle) {
                let kind = "task";
                results.push(SearchResult {
                    id: format!("task:{}", task.id),
                    kind,
                    project_id: task.project_id.clone(),
                    task_id: task.id.clone(),
                    title: task.title.clone(),
                    excerpt: format!(
                        "{}{}",
                        prefix,
                        if notes_only {
                            excerpt(task_notes, &needle)
                        } else {
                            excerpt(&format!("{} — {}", task.title, task.details), &needle)
                        }
                    ),
                });
            }
        }
        Ok(results)
    }
}
