//! Areas: the parts of a project its tasks are about, and the order each goal shows them in.
use super::*;

fn area_name(name: &str) -> Result<&str> {
    let name = name.trim();
    if name.is_empty() {
        return Err("Give the area a name.".into());
    }
    if name.chars().count() > 80 {
        return Err("The area name can be up to 80 characters.".into());
    }
    Ok(name)
}

impl Store {
    pub(super) fn remember_area(&self, project_id: &str, name: &str) -> Result<()> {
        sql(self.db.execute(
            "INSERT OR IGNORE INTO task_areas(project_id,name) VALUES(?,?)",
            params![project_id, name],
        ))?;
        Ok(())
    }
    /// The project's area with this name, compared without regard to case, as it was created.
    pub(super) fn known_area(&self, project_id: &str, name: &str) -> Result<Option<String>> {
        sql(self
            .db
            .query_row(
                "SELECT name FROM task_areas WHERE project_id=? AND name=?",
                params![project_id, name],
                |r| r.get(0),
            )
            .optional())
    }
    /// Known areas of every project with how many tasks are in each one.
    pub fn areas(&self) -> Result<Vec<Area>> {
        let mut stmt = sql(self.db.prepare("SELECT a.project_id,a.name,(SELECT COUNT(*) FROM tasks t WHERE t.project_id=a.project_id AND t.area=a.name COLLATE NOCASE) FROM task_areas a ORDER BY a.project_id,a.name"))?;
        let result = sql(stmt
            .query_map([], |r| {
                Ok(Area {
                    project_id: r.get(0)?,
                    name: r.get(1)?,
                    task_count: r.get(2)?,
                })
            })
            .and_then(|rows| rows.collect()));
        result
    }
    /// Adds an area to a project's list before any task is in it.
    pub fn create_area(&self, project_id: &str, name: &str) -> Result<Area> {
        let project = self.project(project_id)?;
        let name = area_name(name)?;
        let added = sql(self.db.execute(
            "INSERT OR IGNORE INTO task_areas(project_id,name) VALUES(?,?)",
            params![project.id, name],
        ))?;
        if added == 0 {
            return Err(format!("“{name}” already exists in this project."));
        }
        Ok(Area {
            project_id: project.id,
            name: name.into(),
            task_count: 0,
        })
    }
    /// Renames an area and moves its tasks and its place in each goal's order along.
    pub fn rename_area(
        &self,
        project_id: &str,
        name: &str,
        new_name: &str,
        actor: &str,
    ) -> Result<Area> {
        validate_actor(actor)?;
        let new_name = area_name(new_name)?;
        let name = name.trim();
        self.write(|| {
            let p = self.project(project_id)?;
            let current = self
                .known_area(&p.id, name)?
                .ok_or("The area doesn't exist in this project.")?;
            if !current.eq_ignore_ascii_case(new_name) && self.known_area(&p.id, new_name)?.is_some() {
                return Err(format!("“{new_name}” already exists in this project."));
            }
            sql(self.db.execute(
                "UPDATE task_areas SET name=? WHERE project_id=? AND name=?",
                params![new_name, p.id, current],
            ))?;
            sql(self.db.execute(
                "UPDATE goal_areas SET name=? WHERE name=? AND goal_id IN(SELECT id FROM goals WHERE project_id=?)",
                params![new_name, current, p.id],
            ))?;
            let at = now();
            for t in self.tasks(Some(&p.id))?.iter().filter(|t| t.area.as_deref().is_some_and(|a| a.eq_ignore_ascii_case(&current))) {
                self.record(&t.id, actor, "area", Some(new_name), at)?;
            }
            sql(self.db.execute(
                "UPDATE tasks SET area=?,updated_at=? WHERE project_id=? AND area=? COLLATE NOCASE",
                params![new_name, at, p.id, current],
            ))?;
            self.areas()?
                .into_iter()
                .find(|a| a.project_id == p.id && a.name == new_name)
                .ok_or_else(|| "Area unavailable.".into())
        })
    }
    /// Removes an area from a project. Its tasks stay, without an area. Returns how many moved.
    pub fn delete_area(&self, project_id: &str, name: &str, actor: &str) -> Result<i64> {
        self.delete_areas(project_id, &[name], actor)
    }

    pub fn delete_areas(&self, project_id: &str, names: &[&str], actor: &str) -> Result<i64> {
        validate_actor(actor)?;
        self.write(|| {
            let p = self.project(project_id)?;
            let at = now();
            let tasks = self.tasks(Some(&p.id))?;
            let mut moved = 0;
            for name in names {
                let current = self
                    .known_area(&p.id, name.trim())?
                    .ok_or("The area doesn't exist in this project.")?;
                sql(self.db.execute(
                    "DELETE FROM task_areas WHERE project_id=? AND name=?",
                    params![p.id, current],
                ))?;
                sql(self.db.execute(
                    "DELETE FROM goal_areas WHERE name=? AND goal_id IN(SELECT id FROM goals WHERE project_id=?)",
                    params![current, p.id],
                ))?;
                for task in tasks.iter().filter(|task| {
                    task.area.as_deref().is_some_and(|area| area.eq_ignore_ascii_case(&current))
                }) {
                    self.record(&task.id, actor, "area", None, at)?;
                }
                moved += sql(self.db.execute(
                    "UPDATE tasks SET area=NULL,updated_at=? WHERE project_id=? AND area=? COLLATE NOCASE",
                    params![at, p.id, current],
                ))? as i64;
            }
            Ok(moved)
        })
    }
    /// Saves a goal's area order. Unknown and repeated names are ignored.
    pub fn set_area_order(
        &self,
        goal_id: &str,
        project_id: &str,
        names: &[String],
    ) -> Result<Goal> {
        let goal = self.goal(goal_id, project_id)?;
        self.write(|| {
            sql(self
                .db
                .execute("DELETE FROM goal_areas WHERE goal_id=?", [&goal.id]))?;
            let mut position = 0;
            for name in names {
                if let Some(name) = self.known_area(&goal.project_id, name.trim())? {
                    position += sql(self.db.execute(
                        "INSERT OR IGNORE INTO goal_areas(goal_id,name,position) VALUES(?,?,?)",
                        params![goal.id, name, position],
                    ))? as i64;
                }
            }
            self.goal(&goal.id, &goal.project_id)
        })
    }
}
