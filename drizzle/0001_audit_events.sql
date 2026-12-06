CREATE TABLE `proofline_audit_events` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace` text NOT NULL,
	`sequence` integer NOT NULL,
	`value` text NOT NULL,
	FOREIGN KEY (`workspace`) REFERENCES `proofline_workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "valid_audit_document" CHECK(json_valid("proofline_audit_events"."value"))
);
