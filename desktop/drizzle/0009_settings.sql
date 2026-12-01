CREATE TABLE `settings` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`chosen` text NOT NULL,
	`deletedAt` integer,
	`version` text NOT NULL,
	`originSource` text NOT NULL,
	`originCreatedAt` integer NOT NULL,
	`originDeviceId` text NOT NULL,
	`originFile` text,
	`originLine` integer,
	`originText` text
);
