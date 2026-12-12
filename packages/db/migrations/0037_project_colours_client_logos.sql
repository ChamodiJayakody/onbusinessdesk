ALTER TABLE "contacts" ADD COLUMN "logo_png" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "color" text;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_logo_size_chk" CHECK (length("contacts"."logo_png") <= 170000);--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_color_chk" CHECK ("projects"."color" ~ '^#[0-9a-f]{6}$');--> statement-breakpoint
-- give every existing project a colour from the palette, in the order they were made
UPDATE "projects" p SET "color" = (ARRAY['#2563eb','#7c3aed','#db2777','#ea580c','#16a34a','#0d9488','#ca8a04','#475569'])[1 + ((n.rn - 1) % 8)::int]
FROM (SELECT "id", row_number() OVER (PARTITION BY "org_id" ORDER BY "created_at", "id") AS rn FROM "projects") n
WHERE n."id" = p."id" AND p."color" IS NULL;
