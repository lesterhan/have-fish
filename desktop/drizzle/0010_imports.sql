-- Written by hand over drizzle-kit's output: the import rows a file already holds, and
-- their queued bodies, get the nil UUID as their import, which names no document.
CREATE TABLE `imports` (
	`id` text PRIMARY KEY NOT NULL,
	`file` text NOT NULL,
	`hash` text NOT NULL,
	`accountId` text NOT NULL,
	`formatId` text,
	`fromDate` text NOT NULL,
	`toDate` text NOT NULL,
	`written` integer NOT NULL,
	`skipped` integer NOT NULL,
	`state` text NOT NULL,
	`deletedAt` integer,
	`version` text NOT NULL,
	`originSource` text NOT NULL,
	`originCreatedAt` integer NOT NULL,
	`originDeviceId` text NOT NULL,
	`originFile` text,
	`originLine` integer,
	`originText` text,
	`originImportId` text
);
--> statement-breakpoint
ALTER TABLE `accounts` ADD `originImportId` text;--> statement-breakpoint
ALTER TABLE `rates` ADD `originImportId` text;--> statement-breakpoint
ALTER TABLE `settings` ADD `originImportId` text;--> statement-breakpoint
ALTER TABLE `transactions` ADD `originImportId` text;
--> statement-breakpoint
UPDATE `transactions` SET `originImportId` = '00000000-0000-0000-0000-000000000000' WHERE `originSource` = 'import';
--> statement-breakpoint
UPDATE `outbox` SET `body` = json_set(`body`, '$.doc.origin.importId', '00000000-0000-0000-0000-000000000000') WHERE `docType` = 'transaction' AND json_extract(`body`, '$.doc.origin.source') = 'import';
