-- Mirro schema (contract section 9). Ids default to gen_random_uuid(), built into PostgreSQL 13+.

CREATE TABLE users (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email         text NOT NULL UNIQUE,
    name          text NOT NULL,
    password_hash text NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE workspaces (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name       text NOT NULL,
    owner_id   uuid NOT NULL REFERENCES users (id),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE workspace_members (
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    role         text NOT NULL CHECK (role IN ('owner', 'editor', 'commenter', 'viewer')),
    PRIMARY KEY (workspace_id, user_id)
);

CREATE TABLE boards (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    title        text NOT NULL,
    created_by   uuid NOT NULL REFERENCES users (id),
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE board_members (
    board_id uuid NOT NULL REFERENCES boards (id) ON DELETE CASCADE,
    user_id  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    role     text NOT NULL CHECK (role IN ('owner', 'editor', 'commenter', 'viewer')),
    PRIMARY KEY (board_id, user_id)
);

CREATE TABLE share_links (
    token      text PRIMARY KEY,
    board_id   uuid NOT NULL REFERENCES boards (id) ON DELETE CASCADE,
    role       text NOT NULL CHECK (role IN ('editor', 'commenter', 'viewer')),
    created_by uuid NOT NULL REFERENCES users (id),
    created_at timestamptz NOT NULL DEFAULT now(),
    revoked    boolean NOT NULL DEFAULT false
);

-- Written by the realtime engine: batched Yjs updates and full snapshots.
CREATE TABLE board_updates (
    id         bigserial PRIMARY KEY,
    board_id   uuid NOT NULL REFERENCES boards (id) ON DELETE CASCADE,
    data       bytea NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX board_updates_board_idx ON board_updates (board_id, id);

CREATE TABLE board_snapshots (
    id             bigserial PRIMARY KEY,
    board_id       uuid NOT NULL REFERENCES boards (id) ON DELETE CASCADE,
    data           bytea NOT NULL,
    upto_update_id bigint NOT NULL,
    label          text,
    kind           text NOT NULL CHECK (kind IN ('auto', 'manual', 'restore')),
    object_count   int,
    created_by     uuid REFERENCES users (id) ON DELETE SET NULL,
    created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX board_snapshots_board_idx ON board_snapshots (board_id, id DESC);

CREATE TABLE comments (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    board_id   uuid NOT NULL REFERENCES boards (id) ON DELETE CASCADE,
    object_id  text,
    parent_id  uuid REFERENCES comments (id) ON DELETE CASCADE,
    author_id  uuid NOT NULL REFERENCES users (id),
    body       text NOT NULL,
    mentions   uuid[] NOT NULL DEFAULT '{}',
    resolved   boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX comments_board_idx ON comments (board_id, created_at);

CREATE TABLE notifications (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    board_id   uuid NOT NULL REFERENCES boards (id) ON DELETE CASCADE,
    comment_id uuid REFERENCES comments (id) ON DELETE CASCADE,
    type       text NOT NULL CHECK (type IN ('mention', 'reply')),
    actor_id   uuid REFERENCES users (id) ON DELETE SET NULL,
    preview    text,
    read_at    timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);

CREATE TABLE ai_jobs (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    board_id    uuid NOT NULL REFERENCES boards (id) ON DELETE CASCADE,
    user_id     uuid NOT NULL REFERENCES users (id),
    type        text NOT NULL CHECK (type IN ('cluster', 'diagram', 'summary', 'critique')),
    status      text NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'undone')),
    progress    int NOT NULL DEFAULT 0,
    stage       text,
    input       jsonb NOT NULL,
    result      jsonb,
    undo_data   jsonb,
    error       text,
    created_at  timestamptz NOT NULL DEFAULT now(),
    started_at  timestamptz,
    finished_at timestamptz
);
CREATE INDEX ai_jobs_status_idx ON ai_jobs (status, created_at);
CREATE INDEX ai_jobs_board_idx ON ai_jobs (board_id, created_at DESC);
-- Not in the contract's list: serves the per-user rate-limit count.
CREATE INDEX ai_jobs_user_idx ON ai_jobs (user_id, created_at DESC);

-- "Mirro AI" authors AI critique comments. '!' is not a BCrypt hash, so no password ever matches it.
INSERT INTO users (id, email, name, password_hash)
VALUES ('00000000-0000-0000-0000-0000000000a1', 'ai@mirro.invalid', 'Mirro AI', '!');
