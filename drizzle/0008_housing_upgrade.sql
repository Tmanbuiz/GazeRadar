CREATE TABLE `cache` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `cache_expires` ON `cache` (`expires`);--> statement-breakpoint
CREATE TABLE `inbound` (
	`owner` text PRIMARY KEY NOT NULL,
	`token` text NOT NULL,
	`created` integer NOT NULL,
	`last_received` integer,
	`last_subject` text,
	`confirm` text,
	`day_start` integer DEFAULT 0 NOT NULL,
	`day_count` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `inbound_token` ON `inbound` (`token`);--> statement-breakpoint
ALTER TABLE `tracking` ADD `checklist` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `tracking` ADD `viewing` integer;--> statement-breakpoint
ALTER TABLE `tracking` ADD `viewing_sent` integer DEFAULT 0 NOT NULL;