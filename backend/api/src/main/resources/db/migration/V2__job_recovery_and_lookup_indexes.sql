-- When a job row was last saved. At startup the worker requeues "running" jobs nobody touched for 30 s:
-- they were left by a worker that stopped mid-job. Nullable on purpose: a row without it is only picked up
-- by the slower 5-minute abandoned-job sweep.
ALTER TABLE ai_jobs ADD COLUMN updated_at timestamptz DEFAULT now();

-- Lookups by the second column of a composite primary key, or by a foreign key, that had no index.
CREATE INDEX boards_workspace_idx ON boards (workspace_id);               -- boards of a workspace
CREATE INDEX board_members_user_idx ON board_members (user_id);           -- boards shared with a user
CREATE INDEX workspace_members_user_idx ON workspace_members (user_id);   -- a user's workspaces
CREATE INDEX share_links_board_idx ON share_links (board_id);             -- a board's share links
CREATE INDEX comments_parent_idx ON comments (parent_id);                 -- thread replies, ON DELETE CASCADE
CREATE INDEX notifications_comment_idx ON notifications (comment_id);     -- ON DELETE CASCADE from comments
