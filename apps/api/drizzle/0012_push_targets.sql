CREATE TABLE IF NOT EXISTS `push_targets` (
	`id` varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`user_id` varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`session_id` varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`endpoint` varchar(1024) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`endpoint_hash` char(64) NOT NULL,
	`p256dh` varchar(87) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`auth` varchar(22) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`lang` enum('pl','en') NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `push_targets_id` PRIMARY KEY(`id`),
	CONSTRAINT `push_targets_session_id_idx` UNIQUE(`session_id`),
	CONSTRAINT `push_targets_endpoint_hash_idx` UNIQUE(`endpoint_hash`),
	INDEX `push_targets_user_id_idx` (`user_id`),
	CONSTRAINT `push_targets_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action,
	CONSTRAINT `push_targets_session_id_sessions_id_fk` FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON DELETE cascade ON UPDATE no action
);
