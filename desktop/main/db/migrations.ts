// Generated from drizzle/ by `bun run db:bundle`. Don't edit it: change schema.ts, then run
// `bun run db:generate --name <change>` and `bun run db:bundle`.
import type { Migration } from './migrate'

export const MIGRATIONS: readonly Migration[] = [
  {
    "tag": "0000_meta",
    "statements": [
      "CREATE TABLE `meta` (\n\t`id` integer PRIMARY KEY NOT NULL,\n\t`ledgerId` text NOT NULL,\n\t`deviceId` text NOT NULL,\n\t`installId` text NOT NULL,\n\t`clockWallMs` integer NOT NULL,\n\t`clockCounter` integer NOT NULL,\n\t`createdAt` integer NOT NULL,\n\tCONSTRAINT \"meta_one_row\" CHECK(\"meta\".\"id\" = 1),\n\tCONSTRAINT \"meta_ledger_id\" CHECK(length(\"meta\".\"ledgerId\") = 32 AND \"meta\".\"ledgerId\" NOT GLOB '*[^0-9a-f]*'),\n\tCONSTRAINT \"meta_device_id\" CHECK(length(\"meta\".\"deviceId\") = 16 AND \"meta\".\"deviceId\" NOT GLOB '*[^0-9a-f]*')\n);"
    ]
  },
  {
    "tag": "0001_ledger",
    "statements": [
      "CREATE TABLE `accounts` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`path` text NOT NULL,\n\t`pathKey` text NOT NULL,\n\t`kind` text NOT NULL,\n\t`deletedAt` integer,\n\t`version` text NOT NULL\n);",
      "CREATE INDEX `accounts_path_key` ON `accounts` (`pathKey`);",
      "CREATE TABLE `postings` (\n\t`transactionId` text NOT NULL,\n\t`position` integer NOT NULL,\n\t`accountId` text NOT NULL,\n\t`amountCents` integer NOT NULL,\n\t`currency` text NOT NULL,\n\tPRIMARY KEY(`transactionId`, `position`),\n\tFOREIGN KEY (`transactionId`) REFERENCES `transactions`(`id`) ON UPDATE no action ON DELETE cascade,\n\tCONSTRAINT \"postings_amount_cents_integer\" CHECK(typeof(\"postings\".\"amountCents\") = 'integer')\n);",
      "CREATE INDEX `postings_account_id` ON `postings` (`accountId`);",
      "CREATE TABLE `transactions` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`date` text NOT NULL,\n\t`description` text NOT NULL,\n\t`deletedAt` integer,\n\t`version` text NOT NULL\n);",
      "CREATE INDEX `transactions_date` ON `transactions` (`date`);"
    ]
  },
  {
    "tag": "0002_origin",
    "statements": [
      "-- Written by hand over drizzle-kit's output. SQLite only adds a NOT NULL column that has a\n-- default, and an origin has none, so both tables are rebuilt. Rows from before origins get\n-- placeholders; no ledger outside the tests has any.\nCREATE TABLE `__new_accounts` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`path` text NOT NULL,\n\t`pathKey` text NOT NULL,\n\t`kind` text NOT NULL,\n\t`deletedAt` integer,\n\t`version` text NOT NULL,\n\t`originSource` text NOT NULL,\n\t`originCreatedAt` integer NOT NULL,\n\t`originDeviceId` text NOT NULL,\n\t`originFile` text,\n\t`originLine` integer,\n\t`originText` text\n);",
      "INSERT INTO `__new_accounts` (`id`, `path`, `pathKey`, `kind`, `deletedAt`, `version`, `originSource`, `originCreatedAt`, `originDeviceId`)\n\tSELECT `id`, `path`, `pathKey`, `kind`, `deletedAt`, `version`, 'manual', 0, '0000000000000000' FROM `accounts`;",
      "DROP TABLE `accounts`;",
      "ALTER TABLE `__new_accounts` RENAME TO `accounts`;",
      "CREATE INDEX `accounts_path_key` ON `accounts` (`pathKey`);",
      "CREATE TABLE `__new_transactions` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`date` text NOT NULL,\n\t`description` text NOT NULL,\n\t`deletedAt` integer,\n\t`version` text NOT NULL,\n\t`originSource` text NOT NULL,\n\t`originCreatedAt` integer NOT NULL,\n\t`originDeviceId` text NOT NULL,\n\t`originFile` text,\n\t`originLine` integer,\n\t`originText` text\n);",
      "INSERT INTO `__new_transactions` (`id`, `date`, `description`, `deletedAt`, `version`, `originSource`, `originCreatedAt`, `originDeviceId`)\n\tSELECT `id`, `date`, `description`, `deletedAt`, `version`, 'manual', 0, '0000000000000000' FROM `transactions`;",
      "DROP TABLE `transactions`;",
      "ALTER TABLE `__new_transactions` RENAME TO `transactions`;",
      "CREATE INDEX `transactions_date` ON `transactions` (`date`);"
    ]
  },
  {
    "tag": "0003_account-currency",
    "statements": [
      "ALTER TABLE `accounts` ADD `currency` text;"
    ]
  },
  {
    "tag": "0004_outbox",
    "statements": [
      "CREATE TABLE `outbox` (\n\t`rowId` text PRIMARY KEY NOT NULL,\n\t`docType` text NOT NULL,\n\t`docId` text NOT NULL,\n\t`version` text NOT NULL,\n\t`body` text NOT NULL\n);",
      "CREATE UNIQUE INDEX `outbox_doc` ON `outbox` (`docType`,`docId`);"
    ]
  },
  {
    "tag": "0005_balances-index",
    "statements": [
      "DROP INDEX `postings_account_id`;",
      "CREATE INDEX `postings_account_balance` ON `postings` (`accountId`,`currency`,`amountCents`);"
    ]
  },
  {
    "tag": "0006_listed-index",
    "statements": [
      "CREATE INDEX `transactions_listed` ON `transactions` (`date`,`originCreatedAt`,`version`,`id`,`deletedAt`) WHERE \"transactions\".\"deletedAt\" IS NULL;"
    ]
  },
  {
    "tag": "0007_account-transaction-index",
    "statements": [
      "CREATE INDEX `postings_account_transaction` ON `postings` (`accountId`,`transactionId`);"
    ]
  },
  {
    "tag": "0008_rates",
    "statements": [
      "CREATE TABLE `rates` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`date` text NOT NULL,\n\t`fromCurrency` text NOT NULL,\n\t`toCurrency` text NOT NULL,\n\t`rate` text NOT NULL,\n\t`published` text,\n\t`deletedAt` integer,\n\t`version` text NOT NULL,\n\t`originSource` text NOT NULL,\n\t`originCreatedAt` integer NOT NULL,\n\t`originDeviceId` text NOT NULL,\n\t`originFile` text,\n\t`originLine` integer,\n\t`originText` text\n);",
      "CREATE INDEX `rates_date` ON `rates` (`date`);"
    ]
  },
  {
    "tag": "0009_settings",
    "statements": [
      "CREATE TABLE `settings` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`name` text NOT NULL,\n\t`chosen` text NOT NULL,\n\t`deletedAt` integer,\n\t`version` text NOT NULL,\n\t`originSource` text NOT NULL,\n\t`originCreatedAt` integer NOT NULL,\n\t`originDeviceId` text NOT NULL,\n\t`originFile` text,\n\t`originLine` integer,\n\t`originText` text\n);"
    ]
  },
  {
    "tag": "0010_imports",
    "statements": [
      "-- Written by hand over drizzle-kit's output: the import rows a file already holds, and\n-- their queued bodies, get the nil UUID as their import, which names no document.\nCREATE TABLE `imports` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`file` text NOT NULL,\n\t`hash` text NOT NULL,\n\t`accountId` text NOT NULL,\n\t`formatId` text,\n\t`fromDate` text NOT NULL,\n\t`toDate` text NOT NULL,\n\t`written` integer NOT NULL,\n\t`skipped` integer NOT NULL,\n\t`state` text NOT NULL,\n\t`deletedAt` integer,\n\t`version` text NOT NULL,\n\t`originSource` text NOT NULL,\n\t`originCreatedAt` integer NOT NULL,\n\t`originDeviceId` text NOT NULL,\n\t`originFile` text,\n\t`originLine` integer,\n\t`originText` text,\n\t`originImportId` text\n);",
      "ALTER TABLE `accounts` ADD `originImportId` text;",
      "ALTER TABLE `rates` ADD `originImportId` text;",
      "ALTER TABLE `settings` ADD `originImportId` text;",
      "ALTER TABLE `transactions` ADD `originImportId` text;",
      "UPDATE `transactions` SET `originImportId` = '00000000-0000-0000-0000-000000000000' WHERE `originSource` = 'import';",
      "UPDATE `outbox` SET `body` = json_set(`body`, '$.doc.origin.importId', '00000000-0000-0000-0000-000000000000') WHERE `docType` = 'transaction' AND json_extract(`body`, '$.doc.origin.source') = 'import';"
    ]
  },
  {
    "tag": "0011_bank-formats",
    "statements": [
      "CREATE TABLE `bankFormats` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`accountId` text NOT NULL,\n\t`header` text NOT NULL,\n\t`date` text NOT NULL,\n\t`amount` text NOT NULL,\n\t`description` text NOT NULL,\n\t`currency` text,\n\t`deletedAt` integer,\n\t`version` text NOT NULL,\n\t`originSource` text NOT NULL,\n\t`originCreatedAt` integer NOT NULL,\n\t`originDeviceId` text NOT NULL,\n\t`originFile` text,\n\t`originLine` integer,\n\t`originText` text,\n\t`originImportId` text\n);"
    ]
  },
  {
    "tag": "0012_rule-id",
    "statements": [
      "-- Written by hand over drizzle-kit's output: each transaction body still waiting to sync\n-- gets ruleId null, as each row has, so sync never reads a body today's schema refuses.\nALTER TABLE `transactions` ADD `ruleId` text;",
      "UPDATE `outbox` SET `body` = json_set(`body`, '$.doc.ruleId', json('null')) WHERE `docType` = 'transaction';"
    ]
  },
  {
    "tag": "0013_balance-checks",
    "statements": [
      "CREATE TABLE `balanceChecks` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`accountId` text NOT NULL,\n\t`date` text NOT NULL,\n\t`amount` text NOT NULL,\n\t`currency` text NOT NULL,\n\t`deletedAt` integer,\n\t`version` text NOT NULL,\n\t`originSource` text NOT NULL,\n\t`originCreatedAt` integer NOT NULL,\n\t`originDeviceId` text NOT NULL,\n\t`originFile` text,\n\t`originLine` integer,\n\t`originText` text,\n\t`originImportId` text\n);"
    ]
  },
  {
    "tag": "0014_bank-format-reads",
    "statements": [
      "-- Written by hand over drizzle-kit's output: each bank format body still waiting to sync\n-- gets the four new fields, so sync never reads a body today's schema refuses.\nALTER TABLE `bankFormats` ADD `status` text;",
      "ALTER TABLE `bankFormats` ADD `paid` text;",
      "ALTER TABLE `bankFormats` ADD `fee` text;",
      "ALTER TABLE `bankFormats` ADD `byCurrency` text DEFAULT '[]' NOT NULL;",
      "UPDATE `outbox` SET `body` = json_set(`body`, '$.doc.status', json('null'), '$.doc.paid', json('null'), '$.doc.fee', json('null'), '$.doc.byCurrency', json('[]')) WHERE `docType` = 'bankFormat';"
    ]
  },
  {
    "tag": "0015_joined-transfers",
    "statements": [
      "ALTER TABLE `postings` ADD `date` text;",
      "CREATE INDEX `postings_dated` ON `postings` (`accountId`,`currency`,`date`) WHERE \"postings\".\"date\" IS NOT NULL;",
      "ALTER TABLE `transactions` ADD `joinedInto` text;",
      "CREATE INDEX `transactions_joined_into` ON `transactions` (`joinedInto`) WHERE \"transactions\".\"joinedInto\" IS NOT NULL;"
    ]
  }
]
