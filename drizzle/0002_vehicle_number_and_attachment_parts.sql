CREATE TABLE `registration_attachment_parts` (
	`registration_id` text NOT NULL,
	`kind` text NOT NULL,
	`part` integer NOT NULL,
	`data` blob NOT NULL,
	PRIMARY KEY(`registration_id`, `kind`, `part`),
	FOREIGN KEY (`registration_id`) REFERENCES `registrations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `registrations` ADD `vehicle_number` text;