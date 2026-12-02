// User-authored custom themes. One row per theme per user. The palette
// is serialized as JSON in `palette_json`; the themes package's
// catalog layer deserializes + validates when assembling the merged
// catalog for a session.

import { integer, sqliteTable, text, index } from "drizzle-orm/sqlite-core";
import { user } from "./users";

export const customTheme = sqliteTable(
  "custom_theme",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    kind: text("kind").notNull(),
    monacoBase: text("monaco_base").notNull(),
    paletteJson: text("palette_json").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => ({
    byUser: index("idx_custom_theme_user").on(table.userId),
  }),
);
