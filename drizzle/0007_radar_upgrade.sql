CREATE TABLE `embeddings` (
	`key` text PRIMARY KEY NOT NULL,
	`vector` text NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `embeddings_created` ON `embeddings` (`created`);--> statement-breakpoint
CREATE TABLE `source_directory` (
	`url` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`provider` text NOT NULL,
	`region` text DEFAULT '' NOT NULL,
	`jobs` integer DEFAULT 0 NOT NULL,
	`last_ok` integer NOT NULL,
	`added` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `source_directory_recent` ON `source_directory` (`last_ok`);--> statement-breakpoint
CREATE TABLE `tracking` (
	`owner` text NOT NULL,
	`url` text NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`follow_up` integer,
	`follow_up_sent` integer DEFAULT 0 NOT NULL,
	`deadline_sent` integer DEFAULT 0 NOT NULL,
	`updated` integer NOT NULL,
	PRIMARY KEY(`owner`, `url`)
);
--> statement-breakpoint
CREATE INDEX `tracking_follow_up` ON `tracking` (`follow_up_sent`,`follow_up`);--> statement-breakpoint
CREATE INDEX `opportunities_state_kind` ON `opportunities` (`state`,`category`);