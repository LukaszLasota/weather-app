CREATE TABLE IF NOT EXISTS `climate_normals` (
	`source` varchar(8) NOT NULL,
	`cell_lat` decimal(5,2) NOT NULL,
	`cell_lon` decimal(5,2) NOT NULL,
	`month_day` char(5) NOT NULL,
	`stats` json NOT NULL,
	CONSTRAINT `climate_normals_source_cell_lat_cell_lon_month_day_pk` PRIMARY KEY(`source`,`cell_lat`,`cell_lon`,`month_day`)
);
