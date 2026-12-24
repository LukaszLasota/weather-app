CREATE TABLE IF NOT EXISTS `account_mails` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`address_hash` char(64) NOT NULL,
	`purpose` enum('account','again','reset') NOT NULL,
	`reserved_at` datetime(3) NOT NULL,
	CONSTRAINT `account_mails_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `account_mails_address_hash_idx` ON `account_mails` (`address_hash`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `account_mails_reserved_at_idx` ON `account_mails` (`reserved_at`);