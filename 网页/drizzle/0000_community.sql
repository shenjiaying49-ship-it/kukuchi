CREATE TABLE posts (
  id TEXT PRIMARY KEY NOT NULL,
  author_id TEXT NOT NULL,
  title TEXT NOT NULL,
  note TEXT NOT NULL,
  photo TEXT NOT NULL,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE comments (
  id TEXT PRIMARY KEY NOT NULL,
  post_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX comments_post ON comments(post_id);
--> statement-breakpoint
CREATE TABLE likes (
  post_id TEXT NOT NULL,
  visitor_id TEXT NOT NULL,
  PRIMARY KEY (post_id, visitor_id)
);
