ALTER TABLE "invitations" ADD COLUMN "link_secret" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "avatar_png" text;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_avatar_size_chk" CHECK (length("avatar_png") <= 170000);
