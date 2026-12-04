ALTER TABLE `settings` ADD `pay_day` integer;--> statement-breakpoint
ALTER TABLE `settings` ADD `closing_day` integer DEFAULT 31 NOT NULL;--> statement-breakpoint
ALTER TABLE `settings` ADD `pay_month_offset` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `settings` ADD `pay_day_shift` text DEFAULT 'before' NOT NULL;