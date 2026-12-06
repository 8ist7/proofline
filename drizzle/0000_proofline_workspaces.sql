CREATE TABLE `proofline_workspaces` (
	`id` text PRIMARY KEY NOT NULL,
	`body` text NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	CONSTRAINT "valid_workspace_document" CHECK(json_valid("proofline_workspaces"."body"))
);
