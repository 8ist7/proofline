import { sql } from 'drizzle-orm';
import { check, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
export const prooflineWorkspaces = sqliteTable('proofline_workspaces', {
  id: text('id').primaryKey().notNull(),
  body: text('body').notNull(),
  revision: integer('revision').default(0).notNull()
}, table => [check('valid_workspace_document', sql`json_valid(${table.body})`)]);

export const prooflineAuditEvents = sqliteTable('proofline_audit_events', {
  id: text('id').primaryKey().notNull(),
  workspace: text('workspace').notNull().references(() => prooflineWorkspaces.id),
  sequence: integer('sequence').notNull(),
  value: text('value').notNull()
}, table => [check('valid_audit_document', sql`json_valid(${table.value})`)]);
