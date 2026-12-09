-- Ensure moment_comments table and indexes are formally tracked in D1 SQL migrations
CREATE TABLE IF NOT EXISTS `moment_comments` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `moment_id` integer NOT NULL REFERENCES `moments`(`id`) ON DELETE CASCADE,
  `user_id` integer REFERENCES `users`(`id`) ON DELETE CASCADE,
  `content` text NOT NULL,
  `guest_name` text DEFAULT '',
  `guest_email` text DEFAULT '',
  `guest_website` text DEFAULT '',
  `approved` integer DEFAULT 1 NOT NULL,
  `created_at` integer DEFAULT (unixepoch()) NOT NULL,
  `updated_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `moment_comments_moment_created_at_idx` ON `moment_comments` (`moment_id`, `created_at`);
--> statement-breakpoint
UPDATE `info` SET `value` = '13' WHERE `key` = 'migration_version';
