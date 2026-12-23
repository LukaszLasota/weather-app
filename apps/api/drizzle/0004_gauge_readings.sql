CREATE TABLE IF NOT EXISTS `gauge_readings` (
	`measured_at` datetime NOT NULL,
	`gauge_id` varchar(12) NOT NULL,
	`level_cm` smallint NOT NULL,
	CONSTRAINT `gauge_readings_measured_at_gauge_id_pk` PRIMARY KEY(`measured_at`,`gauge_id`)
);
