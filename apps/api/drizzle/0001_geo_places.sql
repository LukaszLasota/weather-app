CREATE TABLE IF NOT EXISTS `geo_places` (
	`id` int unsigned NOT NULL,
	`shown_id` int unsigned NOT NULL,
	`name` varchar(200) NOT NULL,
	`country_code` char(2) NOT NULL,
	`latitude` decimal(7,5) NOT NULL,
	`longitude` decimal(8,5) NOT NULL,
	CONSTRAINT `geo_places_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `geo_places_lat_lon_idx` ON `geo_places` (`latitude`,`longitude`);