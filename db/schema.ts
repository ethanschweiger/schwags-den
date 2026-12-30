import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const rooms = sqliteTable("rooms", {
  code: text("code").primaryKey(),
  revision: integer("revision").notNull(),
  state: text("state").notNull(),
  touched: integer("touched").notNull(),
});
