ALTER TABLE `account_data` ADD IF NOT EXISTS `notifications` json;--> statement-breakpoint
ALTER TABLE `push_targets` ADD IF NOT EXISTS `told` json;