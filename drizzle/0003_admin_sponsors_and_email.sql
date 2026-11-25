CREATE TABLE `registration_emails` (
	`id` text PRIMARY KEY NOT NULL,
	`registration_id` text NOT NULL,
	`kind` text NOT NULL,
	`decision_version` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`claim_token` text,
	`lease_until` integer,
	`sent_at` integer,
	`last_error` text,
	FOREIGN KEY (`registration_id`) REFERENCES `registrations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `registration_emails_registration_idx` ON `registration_emails` (`registration_id`);--> statement-breakpoint
CREATE TABLE `sponsors` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`tier` text NOT NULL,
	`heading` text NOT NULL,
	`about` text NOT NULL,
	`address` text NOT NULL,
	`email` text NOT NULL,
	`phone` text NOT NULL,
	`website` text NOT NULL,
	`socials` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`logo` blob NOT NULL,
	`logo_type` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `registrations` ADD `decision` text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE `registrations` ADD `decision_version` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `registrations` ADD `reviewed_at` integer;
--> statement-breakpoint
CREATE TRIGGER registration_receipt_email AFTER INSERT ON registrations
BEGIN
  INSERT INTO registration_emails (id, registration_id, kind, created_at)
  VALUES (NEW.id || ':receipt', NEW.id, 'receipt', NEW.created_at);
END;
--> statement-breakpoint
CREATE TRIGGER registration_decision_email AFTER UPDATE OF decision ON registrations
WHEN NEW.decision <> OLD.decision AND NEW.decision IN ('accepted', 'rejected')
BEGIN
  INSERT INTO registration_emails (id, registration_id, kind, decision_version, created_at)
  VALUES (NEW.id || ':' || NEW.decision_version, NEW.id, NEW.decision, NEW.decision_version,
    CAST(strftime('%s', 'now') AS INTEGER) * 1000);
END;
