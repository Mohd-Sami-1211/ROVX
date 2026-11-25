ALTER TABLE `registrations` ADD `vehicle_category` text;--> statement-breakpoint
ALTER TABLE `registrations` ADD `opting_for_stay` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `registrations` ADD `identity_proof` blob;--> statement-breakpoint
ALTER TABLE `registrations` ADD `identity_proof_type` text;--> statement-breakpoint
ALTER TABLE `registrations` ADD `vehicle_photo` blob;--> statement-breakpoint
ALTER TABLE `registrations` ADD `vehicle_photo_type` text;