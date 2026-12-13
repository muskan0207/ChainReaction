-- ChainReaction Initial PostgreSQL Schema Migration
-- Matches backend/prisma/schema.prisma

CREATE TYPE "WorkspaceRole" AS ENUM ('OWNER', 'EDITOR', 'VIEWER');
CREATE TYPE "ProjectDomain" AS ENUM ('SOFTWARE', 'OPERATIONS', 'SUPPLY_CHAIN', 'INFRASTRUCTURE', 'HEALTHCARE', 'EDUCATION', 'CLOUD');
CREATE TYPE "SimulationRunStatus" AS ENUM ('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED');
CREATE TYPE "SimulationExecutionMode" AS ENUM ('DETERMINISTIC', 'PROBABILISTIC');
CREATE TYPE "SimulationFailureMode" AS ENUM ('COMPLETE_OUTAGE', 'DEGRADED_LATENCY', 'CAPACITY_DROP', 'PARTITION');

CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "avatar_color" TEXT NOT NULL DEFAULT '#6366F1',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "sessions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "token_family" TEXT NOT NULL,
    "refresh_token_hash" TEXT NOT NULL,
    "user_agent" TEXT,
    "ip_address" TEXT,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "workspaces" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "workspaces_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "workspace_members" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role" "WorkspaceRole" NOT NULL DEFAULT 'EDITOR',
    "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "workspace_members_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "workspace_invitations" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "WorkspaceRole" NOT NULL DEFAULT 'EDITOR',
    "token_hash" TEXT NOT NULL,
    "invited_by_id" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "accepted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "workspace_invitations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "projects" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "created_by_id" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "domain" "ProjectDomain" NOT NULL DEFAULT 'SOFTWARE',
    "template_id" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "nodes" (
    "id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "client_key" TEXT NOT NULL,
    "node_type" TEXT NOT NULL DEFAULT 'systemNode',
    "label" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "health" TEXT NOT NULL DEFAULT 'healthy',
    "criticality" TEXT NOT NULL DEFAULT 'medium',
    "criticality_score" INTEGER NOT NULL DEFAULT 3,
    "description" TEXT NOT NULL DEFAULT '',
    "failure_probability" DOUBLE PRECISION NOT NULL DEFAULT 5,
    "recovery_time_minutes" DOUBLE PRECISION NOT NULL DEFAULT 30,
    "operational_cost_per_hour" DOUBLE PRECISION NOT NULL DEFAULT 250,
    "position_x" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "position_y" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "width" DOUBLE PRECISION,
    "height" DOUBLE PRECISION,
    "parent_client_key" TEXT,
    "owner" TEXT,
    "region" TEXT,
    "capacity" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "custom_metadata" JSONB NOT NULL DEFAULT '{}',
    "is_group" BOOLEAN NOT NULL DEFAULT false,
    "group_accent" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "nodes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "edges" (
    "id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "client_key" TEXT NOT NULL,
    "source_node_id" TEXT NOT NULL,
    "target_node_id" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT 'Depends on',
    "dependency_type" TEXT NOT NULL DEFAULT 'sync',
    "strength" TEXT NOT NULL DEFAULT 'medium',
    "strength_score" INTEGER NOT NULL DEFAULT 3,
    "propagation_probability" DOUBLE PRECISION NOT NULL DEFAULT 80,
    "propagation_delay_minutes" DOUBLE PRECISION NOT NULL DEFAULT 2,
    "required" BOOLEAN NOT NULL DEFAULT true,
    "description" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "edges_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "edges_no_self_loop" CHECK ("source_node_id" <> "target_node_id")
);

CREATE TABLE "scenarios" (
    "id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "created_by_id" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "trigger_node_ids" TEXT[],
    "failure_mode" "SimulationFailureMode" NOT NULL DEFAULT 'COMPLETE_OUTAGE',
    "severity" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "mode" "SimulationExecutionMode" NOT NULL DEFAULT 'DETERMINISTIC',
    "seed" INTEGER NOT NULL DEFAULT 42,
    "include_recovery" BOOLEAN NOT NULL DEFAULT true,
    "redundancy_protection" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "scenarios_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "simulation_runs" (
    "id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "scenario_id" TEXT,
    "executed_by_id" TEXT,
    "scenario_name" TEXT NOT NULL,
    "status" "SimulationRunStatus" NOT NULL DEFAULT 'COMPLETED',
    "job_id" TEXT,
    "progress" INTEGER NOT NULL DEFAULT 100,
    "is_monte_carlo" BOOLEAN NOT NULL DEFAULT false,
    "config_json" JSONB NOT NULL,
    "metrics_json" JSONB,
    "timeline_json" JSONB,
    "node_outcomes_json" JSONB,
    "monte_carlo_json" JSONB,
    "assumptions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "affected_node_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "cascade_depth" INTEGER NOT NULL DEFAULT 0,
    "truncated_by_safety_limit" BOOLEAN NOT NULL DEFAULT false,
    "summary" TEXT NOT NULL DEFAULT '',
    "error_message" TEXT,
    "executed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),
    CONSTRAINT "simulation_runs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "simulation_events" (
    "id" TEXT NOT NULL,
    "simulation_run_id" TEXT NOT NULL,
    "step_index" INTEGER NOT NULL,
    "time_minutes" DOUBLE PRECISION NOT NULL,
    "type" TEXT NOT NULL,
    "node_id" TEXT NOT NULL,
    "node_label" TEXT NOT NULL,
    "from_status" TEXT NOT NULL,
    "to_status" TEXT NOT NULL,
    "caused_by_node_id" TEXT,
    "caused_by_edge_id" TEXT,
    "depth" INTEGER NOT NULL DEFAULT 0,
    "probability_used" DOUBLE PRECISION,
    "random_roll" DOUBLE PRECISION,
    "message" TEXT NOT NULL,
    CONSTRAINT "simulation_events_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "project_snapshots" (
    "id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "created_by_id" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "node_count" INTEGER NOT NULL,
    "edge_count" INTEGER NOT NULL,
    "nodes_json" JSONB NOT NULL,
    "edges_json" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "project_snapshots_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "activity_logs" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "project_id" TEXT,
    "actor_user_id" TEXT,
    "action" TEXT NOT NULL,
    "project_name" TEXT NOT NULL,
    "details" TEXT NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "activity_logs_pkey" PRIMARY KEY ("id")
);

-- Indexes & Unique Constraints
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
CREATE INDEX "users_email_idx" ON "users"("email");

CREATE UNIQUE INDEX "sessions_refresh_token_hash_key" ON "sessions"("refresh_token_hash");
CREATE INDEX "sessions_user_id_revoked_at_idx" ON "sessions"("user_id", "revoked_at");
CREATE INDEX "sessions_token_family_idx" ON "sessions"("token_family");
CREATE INDEX "sessions_expires_at_idx" ON "sessions"("expires_at");

CREATE UNIQUE INDEX "workspaces_slug_key" ON "workspaces"("slug");
CREATE INDEX "workspaces_slug_idx" ON "workspaces"("slug");

CREATE UNIQUE INDEX "workspace_members_workspace_id_user_id_key" ON "workspace_members"("workspace_id", "user_id");
CREATE INDEX "workspace_members_user_id_idx" ON "workspace_members"("user_id");
CREATE INDEX "workspace_members_workspace_id_role_idx" ON "workspace_members"("workspace_id", "role");

CREATE UNIQUE INDEX "workspace_invitations_token_hash_key" ON "workspace_invitations"("token_hash");
CREATE INDEX "workspace_invitations_workspace_id_email_idx" ON "workspace_invitations"("workspace_id", "email");
CREATE INDEX "workspace_invitations_expires_at_idx" ON "workspace_invitations"("expires_at");

CREATE INDEX "projects_workspace_id_updated_at_idx" ON "projects"("workspace_id", "updated_at" DESC);
CREATE INDEX "projects_workspace_id_domain_idx" ON "projects"("workspace_id", "domain");

CREATE UNIQUE INDEX "nodes_project_id_client_key_key" ON "nodes"("project_id", "client_key");
CREATE INDEX "nodes_project_id_idx" ON "nodes"("project_id");
CREATE INDEX "nodes_project_id_category_idx" ON "nodes"("project_id", "category");

CREATE UNIQUE INDEX "edges_project_id_client_key_key" ON "edges"("project_id", "client_key");
CREATE UNIQUE INDEX "edges_project_id_source_node_id_target_node_id_key" ON "edges"("project_id", "source_node_id", "target_node_id");
CREATE INDEX "edges_project_id_idx" ON "edges"("project_id");
CREATE INDEX "edges_source_node_id_idx" ON "edges"("source_node_id");
CREATE INDEX "edges_target_node_id_idx" ON "edges"("target_node_id");

CREATE INDEX "scenarios_project_id_updated_at_idx" ON "scenarios"("project_id", "updated_at" DESC);

CREATE UNIQUE INDEX "simulation_runs_job_id_key" ON "simulation_runs"("job_id");
CREATE INDEX "simulation_runs_project_id_executed_at_idx" ON "simulation_runs"("project_id", "executed_at" DESC);
CREATE INDEX "simulation_runs_status_idx" ON "simulation_runs"("status");

CREATE INDEX "simulation_events_simulation_run_id_step_index_idx" ON "simulation_events"("simulation_run_id", "step_index");

CREATE INDEX "project_snapshots_project_id_created_at_idx" ON "project_snapshots"("project_id", "created_at" DESC);

CREATE INDEX "activity_logs_workspace_id_created_at_idx" ON "activity_logs"("workspace_id", "created_at" DESC);
CREATE INDEX "activity_logs_project_id_created_at_idx" ON "activity_logs"("project_id", "created_at" DESC);

-- Foreign Keys with Cascading Delete Rules
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "workspace_members" ADD CONSTRAINT "workspace_members_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "workspace_members" ADD CONSTRAINT "workspace_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "workspace_invitations" ADD CONSTRAINT "workspace_invitations_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "workspace_invitations" ADD CONSTRAINT "workspace_invitations_invited_by_id_fkey" FOREIGN KEY ("invited_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects" ADD CONSTRAINT "projects_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects" ADD CONSTRAINT "projects_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "nodes" ADD CONSTRAINT "nodes_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "edges" ADD CONSTRAINT "edges_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "edges" ADD CONSTRAINT "edges_source_node_id_fkey" FOREIGN KEY ("source_node_id") REFERENCES "nodes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "edges" ADD CONSTRAINT "edges_target_node_id_fkey" FOREIGN KEY ("target_node_id") REFERENCES "nodes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "scenarios" ADD CONSTRAINT "scenarios_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "scenarios" ADD CONSTRAINT "scenarios_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "simulation_runs" ADD CONSTRAINT "simulation_runs_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "simulation_runs" ADD CONSTRAINT "simulation_runs_scenario_id_fkey" FOREIGN KEY ("scenario_id") REFERENCES "scenarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "simulation_runs" ADD CONSTRAINT "simulation_runs_executed_by_id_fkey" FOREIGN KEY ("executed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "simulation_events" ADD CONSTRAINT "simulation_events_simulation_run_id_fkey" FOREIGN KEY ("simulation_run_id") REFERENCES "simulation_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "project_snapshots" ADD CONSTRAINT "project_snapshots_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "project_snapshots" ADD CONSTRAINT "project_snapshots_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "activity_logs" ADD CONSTRAINT "activity_logs_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "activity_logs" ADD CONSTRAINT "activity_logs_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "activity_logs" ADD CONSTRAINT "activity_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
