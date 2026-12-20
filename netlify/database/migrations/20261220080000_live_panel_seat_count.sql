ALTER TABLE live_room_programs
  ADD COLUMN panel_seat_count smallint NOT NULL DEFAULT 4
  CHECK (panel_seat_count IN (4, 6, 9, 12));
