PRAGMA foreign_keys=OFF;
-- Frozen historical schema fixture with synthetic data.
BEGIN TRANSACTION;
CREATE TABLE projects(id TEXT PRIMARY KEY NOT NULL,name TEXT NOT NULL,repository_path TEXT,created_at REAL NOT NULL, color INTEGER NOT NULL DEFAULT 0, documents_folder TEXT, icon TEXT);
INSERT INTO projects VALUES('00000000-0000-4000-8000-000000000001','Fixture project',NULL,1.0,0,NULL,'terminal');
CREATE TABLE settings(key TEXT PRIMARY KEY NOT NULL,value TEXT NOT NULL);
INSERT INTO settings VALUES('fixture.setting','preserved');
CREATE TABLE task_categories(project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,name TEXT NOT NULL COLLATE NOCASE,PRIMARY KEY(project_id,name));
INSERT INTO task_categories VALUES('00000000-0000-4000-8000-000000000001','Feature');
CREATE TABLE task_checks(id TEXT PRIMARY KEY NOT NULL,task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,title TEXT NOT NULL,is_complete INTEGER NOT NULL DEFAULT 0 CHECK(is_complete IN(0,1)));
INSERT INTO task_checks VALUES('check','00000000-0000-4000-8000-000000000002','Preserve this check',1);
CREATE TABLE task_documents(task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,path TEXT NOT NULL,actor TEXT NOT NULL CHECK(actor IN('user','agent')),created_at REAL NOT NULL,PRIMARY KEY(task_id,path));
INSERT INTO task_documents VALUES('00000000-0000-4000-8000-000000000002','fixture.md','user',2.0);
CREATE TABLE task_events(id TEXT PRIMARY KEY NOT NULL,task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,actor TEXT CHECK(actor IN('user','agent')),kind TEXT NOT NULL,value TEXT,created_at REAL NOT NULL, agent_profile_id TEXT REFERENCES agent_profiles(id) ON DELETE SET NULL);
INSERT INTO task_events VALUES('legacy-event','00000000-0000-4000-8000-000000000002',NULL,'created',NULL,1.0,NULL);
CREATE TABLE task_messages(id TEXT PRIMARY KEY NOT NULL,task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,author TEXT NOT NULL CHECK(author IN('user','agent')),body TEXT NOT NULL,created_at REAL NOT NULL, agent_profile_id TEXT REFERENCES agent_profiles(id) ON DELETE SET NULL);
INSERT INTO task_messages VALUES('message','00000000-0000-4000-8000-000000000002','agent','Public message',2.0,'00000000-0000-4000-8000-000000000004');
CREATE TABLE task_notes(id TEXT PRIMARY KEY NOT NULL,task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,body TEXT NOT NULL,created_at REAL NOT NULL);
INSERT INTO task_notes VALUES('legacy-note','00000000-0000-4000-8000-000000000002','Private legacy note',2.0);
CREATE TABLE tasks(id TEXT PRIMARY KEY NOT NULL,project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,title TEXT NOT NULL,details TEXT NOT NULL DEFAULT '',category TEXT NOT NULL,assignee TEXT NOT NULL CHECK(assignee IN('user','agent')),status TEXT NOT NULL CHECK(status IN('backlog','todo','inProgress','review','done')),agent_summary TEXT,created_at REAL NOT NULL,updated_at REAL NOT NULL, repository_branch TEXT, commit_hash TEXT, pull_request_url TEXT, pull_request_number INTEGER, position INTEGER NOT NULL DEFAULT 0, archived_at REAL, goal_id TEXT REFERENCES goals(id) ON DELETE SET NULL, agent_profile_id TEXT REFERENCES agent_profiles(id) ON DELETE SET NULL);
INSERT INTO tasks VALUES('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','Migrated task','Public briefing','Feature','agent','todo','Agent delivery',1.0,2.0,'test/fixture','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',NULL,NULL,0,NULL,'00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004');
CREATE TABLE goals(id TEXT PRIMARY KEY NOT NULL,project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,name TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',target_date TEXT,completed_at REAL,created_at REAL NOT NULL, version TEXT, position INTEGER NOT NULL DEFAULT 0);
INSERT INTO goals VALUES('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','Fixture goal','Synthetic goal','2026-12-31',NULL,1.0,NULL,1);
INSERT INTO goals VALUES('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000001','Released goal (v0.4.0)','',NULL,3.0,0.5,'0.4.0',0);
INSERT INTO goals VALUES('00000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000001','Not a version (draft)','',NULL,NULL,2.0,NULL,2);
CREATE TABLE agent_profiles(id TEXT PRIMARY KEY NOT NULL,client TEXT NOT NULL DEFAULT '',name TEXT,color INTEGER NOT NULL DEFAULT 0,avatar TEXT,edited_by_user INTEGER NOT NULL DEFAULT 0 CHECK(edited_by_user IN(0,1)),created_at REAL NOT NULL,active_at REAL NOT NULL,alive_at REAL NOT NULL,ended_at REAL,deleted_at REAL);
INSERT INTO agent_profiles VALUES('00000000-0000-4000-8000-000000000004','claude-code','Fixture agent',2,'ghost:dots',0,1.0,2.0,2.0,NULL,NULL);
CREATE TRIGGER tasks_archive AFTER UPDATE OF status ON tasks WHEN NEW.status<>OLD.status AND (NEW.status='done' OR OLD.status='done') BEGIN UPDATE tasks SET archived_at=CASE WHEN NEW.status='done' THEN (julianday('now')-2440587.5)*86400.0 END WHERE id=NEW.id; END;
CREATE TRIGGER tasks_archive_new AFTER INSERT ON tasks WHEN NEW.status='done' AND NEW.archived_at IS NULL BEGIN UPDATE tasks SET archived_at=(julianday('now')-2440587.5)*86400.0 WHERE id=NEW.id; END;
CREATE INDEX tasks_project_updated ON tasks(project_id,updated_at DESC);
CREATE INDEX tasks_status ON tasks(status);
CREATE INDEX task_messages_task_created ON task_messages(task_id,created_at);
CREATE INDEX tasks_project_status_position ON tasks(project_id,status,position);
CREATE INDEX task_notes_task_created ON task_notes(task_id,created_at);
CREATE INDEX task_events_task_created ON task_events(task_id,created_at);
CREATE INDEX goals_project ON goals(project_id,created_at);
CREATE INDEX tasks_goal ON tasks(goal_id);
CREATE INDEX tasks_archived ON tasks(archived_at) WHERE status='done';
CREATE INDEX tasks_agent_profile ON tasks(agent_profile_id);
ALTER TABLE tasks ADD COLUMN area TEXT;
CREATE TABLE task_areas(project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,name TEXT NOT NULL COLLATE NOCASE,PRIMARY KEY(project_id,name));
CREATE TABLE goal_areas(goal_id TEXT NOT NULL REFERENCES goals(id) ON DELETE CASCADE,name TEXT NOT NULL COLLATE NOCASE,position INTEGER NOT NULL,PRIMARY KEY(goal_id,name));
CREATE TABLE flow_stages(
    id TEXT PRIMARY KEY NOT NULL,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 80),
    status TEXT NOT NULL CHECK(status IN('backlog','todo','inProgress','review','done')),
    position INTEGER NOT NULL);
CREATE INDEX flow_stages_project ON flow_stages(project_id,position);
ALTER TABLE tasks ADD COLUMN flow_stage_id TEXT REFERENCES flow_stages(id) ON DELETE SET NULL;
CREATE TRIGGER task_flow_status AFTER UPDATE OF status,project_id ON tasks
WHEN NEW.flow_stage_id IS NOT NULL AND NOT EXISTS(
        SELECT 1 FROM flow_stages WHERE id=NEW.flow_stage_id AND project_id=NEW.project_id AND status=NEW.status)
BEGIN UPDATE tasks SET flow_stage_id=NULL WHERE id=NEW.id; END;
INSERT INTO flow_stages VALUES('00000000-0000-4000-8000-000000000001:ready','00000000-0000-4000-8000-000000000001','To do','todo',0);
INSERT INTO flow_stages VALUES('00000000-0000-4000-8000-000000000001:implement','00000000-0000-4000-8000-000000000001','Working','inProgress',1);
INSERT INTO flow_stages VALUES('00000000-0000-4000-8000-000000000001:approve','00000000-0000-4000-8000-000000000001','In review','review',2);
INSERT INTO flow_stages VALUES('00000000-0000-4000-8000-000000000001:done','00000000-0000-4000-8000-000000000001','Delivered','done',3);
INSERT INTO task_areas VALUES('00000000-0000-4000-8000-000000000001','Editor');
INSERT INTO goal_areas VALUES('00000000-0000-4000-8000-000000000003','Editor',0);
UPDATE tasks SET area='Editor',flow_stage_id='00000000-0000-4000-8000-000000000001:ready' WHERE id='00000000-0000-4000-8000-000000000002';
INSERT INTO settings VALUES('workspace.icon','compass');
COMMIT;
PRAGMA user_version=15;
PRAGMA foreign_keys=ON;
