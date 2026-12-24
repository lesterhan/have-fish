-- Written by hand over drizzle-kit's output: each bank format body still waiting to sync
-- gets the four new fields, so sync never reads a body today's schema refuses.
ALTER TABLE `bankFormats` ADD `status` text;
--> statement-breakpoint
ALTER TABLE `bankFormats` ADD `paid` text;
--> statement-breakpoint
ALTER TABLE `bankFormats` ADD `fee` text;
--> statement-breakpoint
ALTER TABLE `bankFormats` ADD `byCurrency` text DEFAULT '[]' NOT NULL;
--> statement-breakpoint
UPDATE `outbox` SET `body` = json_set(`body`, '$.doc.status', json('null'), '$.doc.paid', json('null'), '$.doc.fee', json('null'), '$.doc.byCurrency', json('[]')) WHERE `docType` = 'bankFormat';
