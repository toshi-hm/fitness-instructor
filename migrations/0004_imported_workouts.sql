-- 取り込み済みの Apple Watch のワークアウト。運動を削除しても残し、次の送信で戻らないようにする
CREATE TABLE imported_workouts (
  id TEXT PRIMARY KEY,
  workout_id TEXT NOT NULL
);
