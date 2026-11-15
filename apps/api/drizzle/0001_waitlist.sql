CREATE TABLE "waitlist" (
	"email" text PRIMARY KEY NOT NULL,
	"platform" text,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
