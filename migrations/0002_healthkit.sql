-- iPhone のヘルスケアから届く、その日の合計
ALTER TABLE health ADD COLUMN steps INTEGER;
ALTER TABLE health ADD COLUMN active_kcal INTEGER;
