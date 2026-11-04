mod common;
use common::{project, task};
use std::path::Path;
use trama_lib::store::{Store, TaskPatch};

#[test]
fn last_backlog_stage_is_optional_and_preserves_tasks() {
    let s = Store::open(Path::new(":memory:")).unwrap();
    let p = project(&s, "Optional backlog");
    let stage = s.save_flow_stage(&p.id, None, "Ideas", "backlog").unwrap();
    let idea = task(&s, &p.id, "Idea", "backlog");
    s.move_flow_task(&idea.id, &p.id, &stage.id, None, "user")
        .unwrap();
    s.delete_flow_stage(&p.id, &stage.id).unwrap();
    assert!(!s
        .flow_stages(Some(&p.id))
        .unwrap()
        .iter()
        .any(|stage| stage.status == "backlog"));
    let kept = s.task(&idea.id, &p.id).unwrap();
    assert_eq!(kept.status, "backlog");
    assert_eq!(kept.flow_stage_id, None);
    let todo = s
        .flow_stages(Some(&p.id))
        .unwrap()
        .into_iter()
        .find(|stage| stage.status == "todo")
        .unwrap();
    assert!(s.delete_flow_stage(&p.id, &todo.id).is_err());
}

#[test]
fn flow_moves_are_real_ordered_and_survive_other_clients() {
    let s = Store::open(Path::new(":memory:")).unwrap();
    let p = project(&s, "Flow");
    let stages = s.flow_stages(Some(&p.id)).unwrap();
    assert_eq!(stages.len(), 4);
    assert_eq!(stages[0].status, "todo");
    assert_eq!(stages[0].name, "To do");
    assert!(!stages.iter().any(|stage| stage.status == "backlog"));
    let a = task(&s, &p.id, "A", "todo");
    let b = task(&s, &p.id, "B", "todo");
    let c = task(&s, &p.id, "C", "todo");
    let tests = &s
        .save_flow_stage(&p.id, None, "Tests", "inProgress")
        .unwrap();
    let stages = s.flow_stages(Some(&p.id)).unwrap();
    s.move_flow_task(&a.id, &p.id, &tests.id, None, "user")
        .unwrap();
    s.move_flow_task(&b.id, &p.id, &tests.id, Some(&a.id), "user")
        .unwrap();
    s.move_flow_task(&c.id, &p.id, &tests.id, Some(&a.id), "user")
        .unwrap();
    let mut tasks = s.tasks(Some(&p.id)).unwrap();
    tasks.sort_by_key(|t| t.position);
    assert_eq!(
        tasks.iter().map(|t| t.title.as_str()).collect::<Vec<_>>(),
        ["A", "C", "B"]
    );
    assert!(
        tasks
            .iter()
            .all(|t| t.status == "inProgress"
                && t.flow_stage_id.as_deref() == Some(tests.id.as_str()))
    );
    let edited = s
        .edit_task(
            &a.id,
            TaskPatch {
                project_id: p.id.clone(),
                title: Some("Renamed".into()),
                ..Default::default()
            },
        )
        .unwrap();
    assert_eq!(edited.flow_stage_id.as_deref(), Some(tests.id.as_str()));
    let board = s.move_task(&a.id, &p.id, "review", None).unwrap();
    assert_eq!(board.flow_stage_id, None);
    assert_eq!(
        s.task_flow_stage(&board, &stages).unwrap().id,
        format!("{}:approve", p.id)
    );
    assert!(s
        .events(&a.id, &p.id)
        .unwrap()
        .iter()
        .any(|e| e.kind == "flowStage"));
}

#[test]
fn stages_insert_without_reassigning_unplaced_tasks_and_reject_cross_project_moves() {
    let s = Store::open(Path::new(":memory:")).unwrap();
    let p = project(&s, "Flow");
    let other = project(&s, "Other");
    let task = task(&s, &p.id, "Unplaced", "inProgress");
    let original = s.flow_stages(Some(&p.id)).unwrap();
    let tests = s
        .save_flow_stage(&p.id, None, "Tests", "inProgress")
        .unwrap();
    let reordered = s
        .move_flow_stage(&p.id, &tests.id, Some(&original[0].id))
        .unwrap();
    assert_eq!(
        reordered.iter().map(|s| &s.name).collect::<Vec<_>>(),
        ["To do", "Tests", "Working", "In review", "Delivered"]
    );
    assert_eq!(
        s.task_flow_stage(&task, &reordered).unwrap().id,
        original[1].id
    );
    let foreign = s.flow_stages(Some(&other.id)).unwrap();
    assert!(s
        .move_flow_task(&task.id, &p.id, &foreign[0].id, None, "user")
        .is_err());
    assert!(s
        .move_flow_stage(&p.id, &original[0].id, Some(&foreign[0].id))
        .is_err());
    assert!(s.delete_flow_stage(&p.id, &original[3].id).is_err());
    assert!(s
        .save_flow_stage(&p.id, Some(&original[0].id), "Changed", "review")
        .is_err());
    assert!(s.save_flow_stage(&p.id, None, "Shipped", "done").is_err());
    s.save_flow_stage(&p.id, Some(&original[3].id), "Shipped", "done")
        .unwrap();
    let custom = s
        .save_flow_stage(&p.id, None, "Security", "review")
        .unwrap();
    s.move_flow_task(&task.id, &p.id, &custom.id, None, "user")
        .unwrap();
    s.delete_flow_stage(&p.id, &custom.id).unwrap();
    assert_eq!(s.task(&task.id, &p.id).unwrap().status, "review");
    assert_eq!(s.task(&task.id, &p.id).unwrap().flow_stage_id, None);
}

#[test]
fn project_transfer_keeps_stages_and_task_placements() {
    let dir = tempfile::tempdir().unwrap();
    let a = Store::open(&dir.path().join("a.sqlite")).unwrap();
    let path = dir.path().join("b.sqlite");
    drop(Store::open(&path).unwrap());
    let p = project(&a, "Flow");
    let t = task(&a, &p.id, "Task", "todo");
    let tests = a
        .save_flow_stage(&p.id, None, "Tests", "inProgress")
        .unwrap();
    a.move_flow_task(&t.id, &p.id, &tests.id, None, "user")
        .unwrap();
    a.move_project_to(&p.id, &path).unwrap();
    let b = Store::open(&path).unwrap();
    assert_eq!(b.flow_stages(Some(&p.id)).unwrap().len(), 5);
    assert_eq!(
        b.task(&t.id, &p.id).unwrap().flow_stage_id.as_deref(),
        Some(tests.id.as_str())
    );
}

#[test]
fn flow_moves_keep_the_chosen_order_across_goals() {
    let s = Store::open(Path::new(":memory:")).unwrap();
    let p = project(&s, "Shared board");
    let stages = s.flow_stages(Some(&p.id)).unwrap();
    let todo = stages.iter().find(|stage| stage.status == "todo").unwrap();
    let working = stages
        .iter()
        .find(|stage| stage.status == "inProgress")
        .unwrap();
    let goal_a = s.save_goal(None, &p.id, "Release", "", None, None).unwrap();
    let goal_b = s.save_goal(None, &p.id, "Import", "", None, None).unwrap();
    let a = task(&s, &p.id, "Preferences", "inProgress");
    let b = task(&s, &p.id, "Corrupted files", "todo");
    s.edit_task(
        &a.id,
        TaskPatch {
            project_id: p.id.clone(),
            goal_id: Some(Some(goal_a.id.clone())),
            ..Default::default()
        },
    )
    .unwrap();
    for goal in [Some(goal_b.id), None] {
        s.edit_task(
            &b.id,
            TaskPatch {
                project_id: p.id.clone(),
                goal_id: Some(goal),
                ..Default::default()
            },
        )
        .unwrap();
        s.move_flow_task(&a.id, &p.id, &working.id, None, "user")
            .unwrap();
        let moved = s
            .move_flow_task(&a.id, &p.id, &todo.id, Some(&b.id), "user")
            .unwrap();
        assert!(moved.position > s.task(&b.id, &p.id).unwrap().position);
        assert_eq!(moved.goal_id, Some(goal_a.id.clone()));
        // Reordering and reversing the two cards also preserve their goals.
        let moved_b = s
            .move_flow_task(&b.id, &p.id, &todo.id, Some(&a.id), "user")
            .unwrap();
        assert!(moved_b.position > s.task(&a.id, &p.id).unwrap().position);
    }
    let other_stage = s.save_flow_stage(&p.id, None, "Later", "todo").unwrap();
    assert!(s
        .move_flow_task(&a.id, &p.id, &other_stage.id, Some(&b.id), "user")
        .is_err());
    assert!(s
        .move_flow_task(&a.id, &p.id, &todo.id, Some(&a.id), "user")
        .is_err());
}
