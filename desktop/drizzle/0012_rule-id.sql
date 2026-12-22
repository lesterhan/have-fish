-- Written by hand over drizzle-kit's output: each transaction body still waiting to sync
-- gets ruleId null, as each row has, so sync never reads a body today's schema refuses.
ALTER TABLE `transactions` ADD `ruleId` text;
--> statement-breakpoint
UPDATE `outbox` SET `body` = json_set(`body`, '$.doc.ruleId', json('null')) WHERE `docType` = 'transaction';
