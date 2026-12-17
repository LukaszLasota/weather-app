CREATE TABLE IF NOT EXISTS `cache_entries` (
	`key_hash` char(64) NOT NULL,
	`cache_key` varchar(255) NOT NULL,
	`value` json NOT NULL,
	`fetched_at` datetime(3) NOT NULL,
	`fresh_until` datetime(3) NOT NULL,
	`stale_until` datetime(3) NOT NULL,
	CONSTRAINT `cache_entries_key_hash` PRIMARY KEY(`key_hash`)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `upstream_block` (
	`id` tinyint NOT NULL,
	`blocked_until` datetime(3) NOT NULL,
	CONSTRAINT `upstream_block_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `upstream_budget` (
	`window_kind` enum('minute','hour','day','month') NOT NULL,
	`window_start` datetime NOT NULL,
	`cost` decimal(12,4) NOT NULL DEFAULT '0',
	CONSTRAINT `upstream_budget_window_kind_window_start_pk` PRIMARY KEY(`window_kind`,`window_start`)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `cache_entries_stale_until_idx` ON `cache_entries` (`stale_until`);