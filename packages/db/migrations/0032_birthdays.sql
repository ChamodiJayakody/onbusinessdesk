ALTER TABLE "users" ADD COLUMN "birth_month" smallint;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "birth_day" smallint;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "show_birthday" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_birthday_chk" CHECK (("users"."birth_month" is null) = ("users"."birth_day" is null) and ("users"."birth_month" is null or ("users"."birth_month" between 1 and 12 and "users"."birth_day" between 1 and 31)));