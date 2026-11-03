//! Development stages refine the existing board statuses, shared by the app and agents.
use super::*;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FlowStage {
    pub id: String,
    pub project_id: String,
    pub name: String,
    pub status: String,
    pub position: i64,
}
const DEFAULTS: [(&str, &str, &str); 4] = [
    ("ready", "To do", "todo"),
    ("implement", "Working", "inProgress"),
    ("approve", "In review", "review"),
    ("done", "Delivered", "done"),
];
pub(super) fn seed(db: &Connection, project: &str) -> Result<()> {
    for (position, (key, name, status)) in DEFAULTS.iter().enumerate() {
        sql(db.execute(
            "INSERT INTO flow_stages(id,project_id,name,status,position) VALUES(?,?,?,?,?)",
            params![
                format!("{project}:{key}"),
                project,
                name,
                status,
                position as i64
            ],
        ))?;
    }
    Ok(())
}
impl Store {
    pub(super) fn seed_flow_stages(&self, project: &str) -> Result<()> {
        seed(&self.db, project)
    }
    pub fn flow_stages(&self, project: Option<&str>) -> Result<Vec<FlowStage>> {
        let mut stmt = sql(self.db.prepare("SELECT id,project_id,name,status,position FROM flow_stages WHERE (? IS NULL OR project_id=? COLLATE NOCASE) ORDER BY position,id"))?;
        let rows = sql(stmt
            .query_map(params![project, project], |r| {
                Ok(FlowStage {
                    id: r.get(0)?,
                    project_id: r.get(1)?,
                    name: r.get(2)?,
                    status: r.get(3)?,
                    position: r.get(4)?,
                })
            })
            .and_then(|r| r.collect()));
        rows
    }
    fn flow_stage(&self, project: &str, stage: &str) -> Result<FlowStage> {
        self.flow_stages(Some(project))?
            .into_iter()
            .find(|s| s.id.eq_ignore_ascii_case(stage))
            .ok_or_else(|| "The stage doesn't exist in this project.".into())
    }
    pub fn save_flow_stage(
        &self,
        project: &str,
        stage: Option<&str>,
        name: &str,
        status: &str,
    ) -> Result<FlowStage> {
        validate_status(status)?;
        let name = name.trim();
        if name.is_empty() || name.chars().count() > 80 {
            return Err("The stage needs between 1 and 80 characters.".into());
        }
        self.write(|| {
            let p = self.project(project)?;
            // Delivered takes tasks off the board, so it keeps a single stage.
            if status == "done"
                && self
                    .flow_stages(Some(&p.id))?
                    .iter()
                    .any(|s| s.status == "done" && stage.is_none_or(|id| !s.id.eq_ignore_ascii_case(id)))
            {
                return Err("Delivered has a single stage.".into());
            }
            let id = if let Some(id) = stage {
                let current = self.flow_stage(&p.id,id)?;
                // Changing the mapping never silently moves existing work into another status.
                if current.status != status {
                    let stages=self.flow_stages(Some(&p.id))?;
                    if !stages.iter().any(|s|s.id!=current.id&&s.status==current.status){return Err("Keep at least one stage for each board status.".into());}
                    if self.tasks(Some(&p.id))?.iter().any(|t|self.task_flow_stage(t,&stages).is_some_and(|s|s.id==current.id)) {
                        return Err("Move the tasks out before changing this stage's board status.".into());
                    }
                }
                current.id
            } else { id() };
            let position: i64 = sql(self.db.query_row("SELECT COALESCE(MAX(position),-1)+1 FROM flow_stages WHERE project_id=?",[&p.id],|r|r.get(0)))?;
            sql(self.db.execute("INSERT INTO flow_stages(id,project_id,name,status,position) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,status=excluded.status",params![id,p.id,name,status,position]))?;
            self.flow_stage(&p.id,&id)
        })
    }
    pub fn move_flow_stage(
        &self,
        project: &str,
        stage: &str,
        after: Option<&str>,
    ) -> Result<Vec<FlowStage>> {
        self.write(|| {
            let moving = self.flow_stage(project, stage)?;
            let mut order = self.flow_stages(Some(&moving.project_id))?;
            order.retain(|s| s.id != moving.id);
            let index = match after {
                Some(id) => {
                    order
                        .iter()
                        .position(|s| s.id.eq_ignore_ascii_case(id))
                        .ok_or("The preceding stage doesn't exist in this project.")?
                        + 1
                }
                None => 0,
            };
            order.insert(index, moving);
            for (position, s) in order.iter().enumerate() {
                sql(self.db.execute(
                    "UPDATE flow_stages SET position=? WHERE id=?",
                    params![position as i64, s.id],
                ))?;
            }
            self.flow_stages(Some(project))
        })
    }
    pub fn delete_flow_stage(&self, project: &str, stage: &str) -> Result<()> {
        self.write(|| {
            let stage = self.flow_stage(project, stage)?;
            let alternatives = self.flow_stages(Some(project))?;
            if stage.status != "backlog"
                && !alternatives
                    .iter()
                    .any(|s| s.id != stage.id && s.status == stage.status)
            {
                return Err("Keep at least one stage for each board status.".into());
            }
            sql(self
                .db
                .execute("DELETE FROM flow_stages WHERE id=?", [stage.id]))?;
            Ok(())
        })
    }
    /// Null placement falls back to the first stage of the canonical status, including edits by older clients.
    pub fn task_flow_stage<'a>(
        &self,
        task: &Task,
        stages: &'a [FlowStage],
    ) -> Option<&'a FlowStage> {
        stages
            .iter()
            .find(|s| Some(&s.id) == task.flow_stage_id.as_ref() && s.status == task.status)
            .or_else(|| {
                let suffix = match task.status.as_str() {
                    "backlog" => "define",
                    "todo" => "ready",
                    "inProgress" => "implement",
                    "review" => "approve",
                    _ => "done",
                };
                stages.iter().find(|s| {
                    s.id == format!("{}:{suffix}", task.project_id) && s.status == task.status
                })
            })
            .or_else(|| stages.iter().find(|s| s.status == task.status))
    }
    pub fn move_flow_task(
        &self,
        task: &str,
        project: &str,
        stage: &str,
        after: Option<&str>,
        actor: &str,
    ) -> Result<Task> {
        validate_actor(actor)?;
        self.write(|| {
            let previous = self.task(task, project)?;
            let stage = self.flow_stage(&previous.project_id, stage)?;
            if let Some(after) = after {
                let neighbour = self.task(after, &previous.project_id)?;
                let stages = self.flow_stages(Some(&previous.project_id))?;
                if neighbour.id == previous.id
                    || neighbour.goal_id != previous.goal_id
                    || self.task_flow_stage(&neighbour, &stages).map(|s| &s.id) != Some(&stage.id)
                {
                    return Err("The preceding task must be in the same goal and stage.".into());
                }
            }
            self.move_task_inner(
                &previous.id,
                &previous.project_id,
                &stage.status,
                after,
                actor,
            )?;
            sql(self.db.execute(
                "UPDATE tasks SET flow_stage_id=?,updated_at=CASE WHEN flow_stage_id IS NOT ? THEN ? ELSE updated_at END WHERE id=?",
                params![stage.id,stage.id,now(),previous.id],
            ))?;
            if previous.flow_stage_id.as_deref() != Some(&stage.id) {
                self.record(&previous.id, actor, "flowStage", Some(&stage.name), now())?;
            }
            self.task(&previous.id, &previous.project_id)
        })
    }
}
