CREATE TABLE `bankFormats` (
	`id` text PRIMARY KEY NOT NULL,
	`accountId` text NOT NULL,
	`header` text NOT NULL,
	`date` text NOT NULL,
	`amount` text NOT NULL,
	`description` text NOT NULL,
	`currency` text,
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
