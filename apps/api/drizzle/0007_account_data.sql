CREATE TABLE IF NOT EXISTS `account_data` (
	`user_id` varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`version` int unsigned NOT NULL,
	`places` json NOT NULL,
	`settings` json,
	`saves` json NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `account_data_user_id` PRIMARY KEY(`user_id`),
	CONSTRAINT `account_data_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action
);
