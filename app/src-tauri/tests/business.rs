mod common;
use common::{project, task};
use std::path::Path;
use trama_lib::store::{Store, TaskInput, TaskPatch};

fn memory() -> Store {
    Store::open(Path::new(":memory:")).unwrap()
}
fn order(s: &Store, p: &str, status: &str) -> Vec<String> {
    let mut all = s
        .tasks(Some(p))
        .unwrap()
        .into_iter()
        .filter(|t| t.status == status)
        .collect::<Vec<_>>();
    all.sort_by_key(|t| t.position);
    all.into_iter().map(|t| t.title).collect()
}

#[test]
fn task_reordering_and_status_events_follow_board_rules() {
    let s = memory();
    let p = project(&s, "Board");
    let a = task(&s, &p.id, "A", "todo");
    let b = task(&s, &p.id, "B", "todo");
    let c = task(&s, &p.id, "C", "todo");
    s.move_task(&a.id, &p.id, "todo", None).unwrap();
    s.move_task(&b.id, &p.id, "todo", Some(&a.id)).unwrap();
    assert_eq!(order(&s, &p.id, "todo"), ["A", "B", "C"]);
    assert!(s
        .events(&a.id, &p.id)
        .unwrap()
        .iter()
        .all(|e| e.kind != "status"));
    s.move_task_as(&c.id, &p.id, "inProgress", Some(&a.id), "agent")
        .unwrap();
    let d = task(&s, &p.id, "D", "inProgress");
    s.move_task(&c.id, &p.id, "inProgress", Some(&d.id))
        .unwrap();
    assert_eq!(order(&s, &p.id, "inProgress"), ["D", "C"]);
    let events = s
        .events(&c.id, &p.id)
        .unwrap()
        .into_iter()
        .filter(|e| e.kind == "status")
        .collect::<Vec<_>>();
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].actor.as_deref(), Some("agent"));
    assert_eq!(events[0].value.as_deref(), Some("inProgress"));
}

#[test]
fn backlog_and_the_archive_follow_the_task_lifecycle() {
    let s = memory();
    let p = project(&s, "Lifecycle");
    let idea = task(&s, &p.id, "Idea", "backlog");
    assert_eq!(
        s.move_task(&idea.id, &p.id, "todo", None).unwrap().status,
        "todo"
    );
    for status in ["preparing", "reserved"] {
        let error = s
            .move_task(&idea.id, &p.id, status, None)
            .unwrap_err()
            .to_string();
        assert!(
            error.contains("no longer exists") && error.contains("backlog"),
            "{error}"
        );
    }
    let t = task(&s, &p.id, "Archive", "todo");
    assert!(t.archived_at.is_none());
    let before = trama_lib::store::now();
    let done = s.move_task(&t.id, &p.id, "done", None).unwrap();
    let archived = done.archived_at.expect("done goes to the Archive");
    assert!((archived - before).abs() < 5.0);
    let edited = s
        .edit_task(
            &t.id,
            TaskPatch {
                project_id: p.id.clone(),
                title: Some("Renamed in the Archive".into()),
                ..Default::default()
            },
        )
        .unwrap();
    assert_eq!(edited.archived_at, Some(archived));
    assert!(s
        .move_task(&t.id, &p.id, "todo", None)
        .unwrap()
        .archived_at
        .is_none());
}

#[test]
fn title_autosave_preserves_agent_status_and_nullable_delivery_can_be_cleared() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("race.sqlite");
    let user = Store::open(&path).unwrap();
    let agent = Store::open(&path).unwrap();
    let p = project(&user, "Concurrent");
    let t = task(&user, &p.id, "Original", "todo");
    agent
        .move_task_as(&t.id, &p.id, "inProgress", None, "agent")
        .unwrap();
    let result = user
        .edit_task(
            &t.id,
            TaskPatch {
                project_id: p.id.clone(),
                title: Some("New title".into()),
                ..Default::default()
            },
        )
        .unwrap();
    assert_eq!(
        (&result.title, &result.status),
        (&"New title".to_string(), &"inProgress".to_string())
    );
    user.edit_task(
        &t.id,
        TaskPatch {
            project_id: p.id.clone(),
            agent_summary: Some(Some("Summary".into())),
            repository_branch: Some(Some("test/branch".into())),
            commit_hash: Some(Some("a".repeat(40))),
            pull_request_url: Some(Some("https://github.com/example/repo/pull/1".into())),
            pull_request_number: Some(Some(1)),
            ..Default::default()
        },
    )
    .unwrap();
    let patch:TaskPatch=serde_json::from_value(serde_json::json!({"projectId":p.id,"agentSummary":null,"repositoryBranch":null,"commitHash":null,"pullRequestUrl":null,"pullRequestNumber":null})).unwrap();
    let cleared = user.edit_task(&t.id, patch).unwrap();
    assert!(
        cleared.agent_summary.is_none()
            && cleared.repository_branch.is_none()
            && cleared.commit_hash.is_none()
            && cleared.pull_request_url.is_none()
            && cleared.pull_request_number.is_none()
    );
    for field in ["title", "details", "category", "assignee", "status"] {
        let mut value = serde_json::json!({"projectId":p.id});
        value[field] = serde_json::Value::Null;
        assert!(
            serde_json::from_value::<TaskPatch>(value).is_err(),
            "{field} must refuse explicit null"
        );
    }
}

#[test]
fn invalid_task_input_rolls_back_without_leaving_events() {
    let s = memory();
    let p = project(&s, "Validation");
    let base = TaskInput {
        project_id: p.id.clone(),
        title: "Valid".into(),
        category: "Feature".into(),
        assignee: "agent".into(),
        status: "todo".into(),
        ..Default::default()
    };
    for field in ["title", "category", "assignee", "status", "pr", "actor"] {
        let mut input = base.clone();
        let actor = if field == "actor" {
            "intruder"
        } else {
            "agent"
        };
        match field {
            "title" => input.title = " ".into(),
            "category" => input.category = " ".into(),
            "assignee" => input.assignee = "intruder".into(),
            "status" => input.status = "unknown".into(),
            "pr" => input.pull_request_number = Some(0),
            _ => {}
        }
        assert!(s.save_task_as(None, input, actor).is_err(), "{field}");
    }
    assert!(s.tasks(Some(&p.id)).unwrap().is_empty());
}

#[test]
fn deleting_a_goal_unlinks_tasks_and_cross_project_assignments_are_rejected() {
    let s = memory();
    let p = project(&s, "Goals");
    let other = project(&s, "Other");
    let t = task(&s, &p.id, "Task", "todo");
    let goal = s
        .save_goal(
            None,
            &p.id,
            " Goal ",
            " Description ",
            Some("2026-12-01"),
            None,
        )
        .unwrap();
    assert_eq!(
        (&goal.name, &goal.description),
        (&"Goal".to_string(), &"Description".to_string())
    );
    let edited = s
        .save_goal(Some(&goal.id), &p.id, "Updated", "New", None, None)
        .unwrap();
    assert!(edited.target_date.is_none());
    assert!(s
        .complete_goal(&goal.id, &p.id, true)
        .unwrap()
        .completed_at
        .is_some());
    assert!(s
        .complete_goal(&goal.id, &p.id, false)
        .unwrap()
        .completed_at
        .is_none());
    s.edit_task(
        &t.id,
        TaskPatch {
            project_id: p.id.clone(),
            goal_id: Some(Some(goal.id.clone())),
            ..Default::default()
        },
    )
    .unwrap();
    let foreign = s
        .save_goal(None, &other.id, "Foreign", "", None, None)
        .unwrap();
    assert!(s
        .edit_task(
            &t.id,
            TaskPatch {
                project_id: p.id.clone(),
                goal_id: Some(Some(foreign.id)),
                ..Default::default()
            }
        )
        .is_err());
    s.delete_goal(&goal.id, &p.id).unwrap();
    assert!(s.task(&t.id, &p.id).unwrap().goal_id.is_none());
    assert!(s.save_goal(None, &p.id, "", "", None, None).is_err());
    assert!(s
        .save_goal(None, &p.id, "Invalid date", "", Some("2026-02-30"), None)
        .is_err());
}

#[test]
fn goals_keep_a_version_and_the_order_the_person_gives_them() {
    let s = memory();
    let p = project(&s, "Goals");
    let first = s
        .save_goal(None, &p.id, "First", "", None, Some(" 0.4.1 "))
        .unwrap();
    let second = s.save_goal(None, &p.id, "Second", "", None, None).unwrap();
    let third = s
        .save_goal(None, &p.id, "Third", "", None, Some(""))
        .unwrap();
    assert_eq!(first.version.as_deref(), Some("0.4.1"));
    assert!(third.version.is_none());
    assert!(s
        .save_goal(None, &p.id, "Long", "", None, Some(&"9".repeat(25)))
        .is_err());
    let names =
        |goals: Vec<trama_lib::store::Goal>| goals.into_iter().map(|g| g.name).collect::<Vec<_>>();
    assert_eq!(
        names(s.goals(Some(&p.id)).unwrap()),
        ["First", "Second", "Third"]
    );
    assert_eq!(
        names(s.move_goal(&third.id, &p.id, None).unwrap()),
        ["Third", "First", "Second"]
    );
    assert_eq!(
        names(s.move_goal(&third.id, &p.id, Some(&second.id)).unwrap()),
        ["First", "Second", "Third"]
    );
    let edited = s
        .save_goal(Some(&first.id), &p.id, "First", "", None, None)
        .unwrap();
    assert!(edited.version.is_none());
    let other = project(&s, "Other");
    assert!(s.move_goal(&first.id, &other.id, None).is_err());
}

#[test]
fn new_projects_seed_editable_areas_without_assigning_tasks() {
    let s = memory();
    let p = project(&s, "Starter areas");
    let expected = ["Design", "Engineering", "Operations", "Product", "Research"];
    let areas = s.areas().unwrap();
    assert_eq!(
        areas.iter().map(|a| a.name.as_str()).collect::<Vec<_>>(),
        expected
    );
    assert!(areas
        .iter()
        .all(|a| a.project_id == p.id && a.task_count == 0));
    assert!(task(&s, &p.id, "New task", "todo").area.is_none());

    s.rename_area(&p.id, "Design", "Interface", "user").unwrap();
    assert_eq!(s.delete_area(&p.id, "Research", "user").unwrap(), 0);
    s.save_project(Some(&p.id), "Updated project", None, None, None, None)
        .unwrap();
    let another = project(&s, "Another project");
    let areas = s.areas().unwrap();
    assert_eq!(
        areas
            .iter()
            .filter(|a| a.project_id == p.id)
            .map(|a| a.name.as_str())
            .collect::<Vec<_>>(),
        ["Engineering", "Interface", "Operations", "Product"]
    );
    assert_eq!(
        areas
            .iter()
            .filter(|a| a.project_id == another.id)
            .map(|a| a.name.as_str())
            .collect::<Vec<_>>(),
        expected
    );
}

#[test]
fn areas_join_the_project_list_and_follow_renames_and_deletes() {
    let s = memory();
    let p = project(&s, "Areas");
    let goal = s
        .save_goal(None, &p.id, "0.4.2", "", None, Some("0.4.2"))
        .unwrap();
    let a = task(&s, &p.id, "A", "todo");
    let b = task(&s, &p.id, "B", "todo");
    let patch = |area: Option<&str>| TaskPatch {
        project_id: p.id.clone(),
        area: Some(area.map(String::from)),
        ..Default::default()
    };
    assert_eq!(
        s.edit_task(&a.id, patch(Some(" Sidebar ")))
            .unwrap()
            .area
            .as_deref(),
        Some("Sidebar")
    );
    // The name already in the list keeps its case, and a blank one means no area.
    assert_eq!(
        s.edit_task(&b.id, patch(Some("sidebar")))
            .unwrap()
            .area
            .as_deref(),
        Some("Sidebar")
    );
    assert!(s.edit_task(&b.id, patch(Some(&"x".repeat(81)))).is_err());
    let areas = s.areas().unwrap();
    assert_eq!(
        areas
            .iter()
            .find(|area| area.name == "Sidebar")
            .unwrap()
            .task_count,
        2
    );
    s.create_area(&p.id, "Agents").unwrap();
    assert!(s.create_area(&p.id, "agents").is_err());
    let names = |v: Vec<&str>| v.into_iter().map(String::from).collect::<Vec<_>>();
    let ordered = s
        .set_area_order(
            &goal.id,
            &p.id,
            &names(vec!["Agents", "unknown", "sidebar", "Agents"]),
        )
        .unwrap();
    assert_eq!(ordered.area_order, ["Agents", "Sidebar"]);
    assert!(s.rename_area(&p.id, "Sidebar", "agents", "user").is_err());
    s.rename_area(&p.id, "sidebar", "Navigation", "agent")
        .unwrap();
    assert_eq!(
        s.task(&a.id, &p.id).unwrap().area.as_deref(),
        Some("Navigation")
    );
    assert_eq!(
        s.goal(&goal.id, &p.id).unwrap().area_order,
        ["Agents", "Navigation"]
    );
    let last = s.events(&a.id, &p.id).unwrap().pop().unwrap();
    assert_eq!(
        (last.kind.as_str(), last.value.as_deref()),
        ("area", Some("Navigation"))
    );
    assert!(s
        .delete_areas(&p.id, &["Navigation", "Unknown"], "user")
        .is_err());
    assert_eq!(s.events(&a.id, &p.id).unwrap().last().unwrap().id, last.id);
    assert_eq!(
        s.goal(&goal.id, &p.id).unwrap().area_order,
        ["Agents", "Navigation"]
    );
    assert_eq!(s.delete_area(&p.id, "Navigation", "user").unwrap(), 2);
    assert!(s.task(&b.id, &p.id).unwrap().area.is_none());
    assert_eq!(s.goal(&goal.id, &p.id).unwrap().area_order, ["Agents"]);
    assert_eq!(s.edit_task(&a.id, patch(Some("  "))).unwrap().area, None);
    s.create_area(&p.id, "Integrations").unwrap();
    s.edit_task(&a.id, patch(Some("Agents"))).unwrap();
    s.edit_task(&b.id, patch(Some("Integrations"))).unwrap();
    assert_eq!(
        s.delete_areas(&p.id, &["Agents", "Integrations"], "user")
            .unwrap(),
        2
    );
    assert!(s.areas().unwrap().iter().all(|area| area.task_count == 0));
    assert!(s.task(&a.id, &p.id).unwrap().area.is_none());
    assert!(s.task(&b.id, &p.id).unwrap().area.is_none());
    assert!(s.goal(&goal.id, &p.id).unwrap().area_order.is_empty());
}

#[test]
fn category_changes_are_atomic_and_preserve_tasks() {
    let s = memory();
    let p = project(&s, "Categories");
    let a = task(&s, &p.id, "A", "todo");
    let b = task(&s, &p.id, "B", "todo");
    s.create_category(&p.id, "Custom").unwrap();
    for t in [&a, &b] {
        s.edit_task(
            &t.id,
            TaskPatch {
                project_id: p.id.clone(),
                category: Some("Custom".into()),
                ..Default::default()
            },
        )
        .unwrap();
    }
    s.rename_category(&p.id, "Custom", "Functionality", "agent")
        .unwrap();
    assert_eq!(s.task(&a.id, &p.id).unwrap().category, "Functionality");
    assert_eq!(s.task(&b.id, &p.id).unwrap().category, "Functionality");
    assert!(s.delete_category(&p.id, "Functionality", None).is_err());
    assert_eq!(s.task(&a.id, &p.id).unwrap().category, "Functionality");
    assert_eq!(
        s.delete_category(&p.id, "Functionality", Some("Fix"))
            .unwrap()
            .moved,
        2
    );
    assert_eq!(s.task(&a.id, &p.id).unwrap().title, "A");
    assert_eq!(s.task(&a.id, &p.id).unwrap().category, "Fix");
    assert_eq!(s.default_category(&p.id).unwrap(), "Bug");
    s.create_category(&p.id, "Funcionalidade").unwrap();
    assert_eq!(s.default_category(&p.id).unwrap(), "Bug");
    assert!(s.create_category(&p.id, "fix").is_err());
    assert!(s
        .delete_categories(&p.id, &["Fix", "Funcionalidade"], Some("Funcionalidade"))
        .is_err());
    assert!(s
        .delete_categories(&p.id, &["Fix", "Unknown"], Some("Bug"))
        .is_err());
    assert_eq!(s.task(&a.id, &p.id).unwrap().category, "Fix");
    assert_eq!(
        s.delete_categories(&p.id, &["Fix", "Funcionalidade"], Some("Bug"))
            .unwrap()
            .moved,
        2
    );
    assert_eq!(s.task(&a.id, &p.id).unwrap().category, "Bug");
    assert_eq!(s.task(&b.id, &p.id).unwrap().category, "Bug");
    assert!(s
        .categories()
        .unwrap()
        .iter()
        .all(|category| category.name != "Fix" && category.name != "Funcionalidade"));
}

#[test]
fn public_search_ignores_case_accents_and_private_notes() {
    let s = memory();
    let p = project(&s, "Search");
    let t = task(&s, &p.id, "Prevenção", "todo");
    s.add_note(&t.id, &p.id, "PRIVATE-SENTINEL-7391").unwrap();
    assert_eq!(s.search_public(&p.id, "PREVENCAO").unwrap().len(), 1);
    assert!(s
        .search_public(&p.id, "PRIVATE-SENTINEL-7391")
        .unwrap()
        .is_empty());
    let details = format!(
        "{}Decisão importante {}",
        "before ".repeat(40),
        "after ".repeat(40)
    );
    s.edit_task(
        &t.id,
        TaskPatch {
            project_id: p.id.clone(),
            details: Some(details),
            ..Default::default()
        },
    )
    .unwrap();
    let hits = s.search_public(&p.id, "DECISAO").unwrap();
    assert!(hits
        .iter()
        .any(|h| h.excerpt.contains("Decisão importante") && h.excerpt.len() < 250));
}

#[test]
fn desktop_search_finds_private_annotations_and_backlog_without_crossing_public_boundary() {
    let s = memory();
    let p = project(&s, "Search");
    let t = task(&s, &p.id, "Ordinary title", "backlog");
    s.add_note(&t.id, &p.id, "First annotation").unwrap();
    s.add_note(&t.id, &p.id, "Anotação particular de prevenção")
        .unwrap();
    let results = s.search("PREVENCAO").unwrap();
    assert_eq!(results.len(), 1);
    assert_eq!(results[0].task_id, t.id);
    assert_eq!(results[0].kind, "task");
    assert!(results[0].excerpt.contains("prevenção"));
    assert!(s.search("   ").unwrap().is_empty());
    assert!(s.search("not present").unwrap().is_empty());
    assert!(s.search_public(&p.id, "PREVENCAO").unwrap().is_empty());
}

#[test]
fn workspace_search_keeps_archived_activity_linked_to_its_task() {
    let s = memory();
    let p = project(&s, "Projects");
    let t = task(&s, &p.id, "Ordinary title", "done");
    let message = s
        .add_message(&t.id, &p.id, "agent", "Decisão pública")
        .unwrap();
    let note = s.add_note(&t.id, &p.id, "Decisão particular").unwrap();
    let result = serde_json::to_value(s.search_workspace("DECISAO").unwrap()).unwrap();
    let results = result["results"].as_array().unwrap();
    assert_eq!(results.len(), 2);
    assert!(results.iter().any(|item| item["kind"] == "message"
        && item["id"] == message.id
        && item["taskId"] == t.id));
    assert!(results.iter().any(|item| item["kind"] == "annotation"
        && item["id"] == note.id
        && item["taskId"] == t.id));
    assert_eq!(s.search_public(&p.id, "DECISAO").unwrap().len(), 1);
}

#[test]
fn workspace_search_returns_partial_matches_until_the_missing_folder_is_restored() {
    let store = memory();
    let dir = tempfile::tempdir().unwrap();
    let notes = dir.path().join("notes");
    let project = store
        .save_project(
            None,
            "Orion project",
            None,
            None,
            Some(notes.to_string_lossy().into_owned()),
            None,
        )
        .unwrap();
    let search = |query| serde_json::to_value(store.search_workspace(query).unwrap()).unwrap();

    let partial = search("Orion");
    assert_eq!(partial["notesUnavailable"], true);
    let matches = partial["results"].as_array().unwrap();
    assert_eq!(matches.len(), 1);
    assert_eq!(matches[0]["id"], project.id);
    assert_eq!(matches[0]["kind"], "project");

    let no_matches = search("Orion guide");
    assert_eq!(no_matches["notesUnavailable"], true);
    assert!(no_matches["results"].as_array().unwrap().is_empty());

    std::fs::create_dir(&notes).unwrap();
    std::fs::write(notes.join("Orion guide.md"), "# Getting started").unwrap();
    let recovered = search("Orion guide");
    assert_eq!(recovered["notesUnavailable"], false);
    let matches = recovered["results"].as_array().unwrap();
    assert_eq!(matches.len(), 1);
    assert_eq!(matches[0]["kind"], "document");
    assert_eq!(matches[0]["id"], "Orion guide.md");
    assert_eq!(matches[0]["projectId"], project.id);
}

#[test]
fn default_categories_cannot_be_deleted_or_renamed_by_either_client() {
    let s = memory();
    let p = project(&s, "Fixed categories");
    let t = task(&s, &p.id, "Keep task", "todo");
    let before = s.categories().unwrap().len();
    for name in trama_lib::store::DEFAULT_CATEGORIES {
        assert!(s.delete_category(&p.id, name, Some("Custom")).is_err());
        assert!(s
            .delete_category_as(&p.id, &name.to_lowercase(), None, "agent")
            .is_err());
        assert!(s.rename_category(&p.id, name, "Changed", "agent").is_err());
    }
    assert_eq!(s.categories().unwrap().len(), before);
    assert_eq!(s.task(&t.id, &p.id).unwrap().category, "Feature");
    assert!(!s.categories().unwrap().iter().any(|c| c.name == "Custom"));
    s.create_category(&p.id, "Disposable").unwrap();
    s.delete_category(&p.id, "Disposable", None).unwrap();
}

#[test]
fn expanded_project_palette_preserves_colors_and_accepts_new_symbols() {
    let s = memory();
    for color in 0..12 {
        let p = s
            .save_project(
                None,
                "Palette",
                None,
                Some(color),
                None,
                Some(Some("database".into())),
            )
            .unwrap();
        assert_eq!(p.color, color);
        assert_eq!(p.icon.as_deref(), Some("database"));
        let updated = s
            .save_project(Some(&p.id), "Palette renamed", None, None, None, None)
            .unwrap();
        assert_eq!(updated.color, color);
        assert_eq!(updated.icon.as_deref(), Some("database"));
    }
    for color in [-1, 12] {
        assert!(s
            .save_project(None, "Invalid", None, Some(color), None, None)
            .is_err());
    }
}
