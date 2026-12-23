CREATE TABLE IF NOT EXISTS `climate_years` (
	`cell_lat` decimal(6,3) NOT NULL,
	`cell_lon` decimal(6,3) NOT NULL,
	`year` smallint NOT NULL,
	`stats` json NOT NULL,
	CONSTRAINT `climate_years_cell_lat_cell_lon_year_pk` PRIMARY KEY(`cell_lat`,`cell_lon`,`year`)
);
