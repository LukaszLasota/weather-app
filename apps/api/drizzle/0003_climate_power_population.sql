ALTER TABLE `climate_normals` MODIFY COLUMN `cell_lat` decimal(6,3) NOT NULL;--> statement-breakpoint
ALTER TABLE `climate_normals` MODIFY COLUMN `cell_lon` decimal(6,3) NOT NULL;--> statement-breakpoint
ALTER TABLE `geo_places` ADD COLUMN IF NOT EXISTS `population` int unsigned DEFAULT 0 NOT NULL;