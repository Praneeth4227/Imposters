-- One row per UTC start date and online mode. Counts are seats, not unique users.
CREATE TABLE IF NOT EXISTS daily_game_activity (
  day date NOT NULL,
  mode text NOT NULL CHECK (mode IN ('public','private','solo')),
  started bigint NOT NULL DEFAULT 0,
  completed bigint NOT NULL DEFAULT 0,
  human_seats bigint NOT NULL DEFAULT 0,
  bot_seats bigint NOT NULL DEFAULT 0,
  completed_seconds bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (day, mode)
);
