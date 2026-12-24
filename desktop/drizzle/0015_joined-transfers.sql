ALTER TABLE `postings` ADD `date` text;--> statement-breakpoint
CREATE INDEX `postings_dated` ON `postings` (`accountId`,`currency`,`date`) WHERE "postings"."date" IS NOT NULL;--> statement-breakpoint
ALTER TABLE `transactions` ADD `joinedInto` text;--> statement-breakpoint
CREATE INDEX `transactions_joined_into` ON `transactions` (`joinedInto`) WHERE "transactions"."joinedInto" IS NOT NULL;