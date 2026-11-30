ALTER TABLE "organizations" ADD COLUMN "logo_png" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "primary_color" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "secondary_color" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "departments" text[] DEFAULT ARRAY['projects','finance','admin']::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_primary_color_chk" CHECK ("organizations"."primary_color" ~ '^#[0-9a-fA-F]{6}$');--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_secondary_color_chk" CHECK ("organizations"."secondary_color" ~ '^#[0-9a-fA-F]{6}$');--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_departments_chk" CHECK ("organizations"."departments" <@ ARRAY['projects','finance','admin']::text[] AND 'admin' = ANY("organizations"."departments"));--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_logo_size_chk" CHECK (length("organizations"."logo_png") <= 170000);