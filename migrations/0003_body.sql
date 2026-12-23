-- 体重計で測る体組成。項目は shared/body.ts
ALTER TABLE health ADD COLUMN body_fat_pct REAL;
ALTER TABLE health ADD COLUMN lean_mass_kg REAL;
ALTER TABLE health ADD COLUMN muscle_kg REAL;
ALTER TABLE health ADD COLUMN skeletal_muscle_kg REAL;
ALTER TABLE health ADD COLUMN visceral_fat REAL;
ALTER TABLE health ADD COLUMN subcutaneous_fat_pct REAL;
ALTER TABLE health ADD COLUMN water_pct REAL;
ALTER TABLE health ADD COLUMN protein_pct REAL;
ALTER TABLE health ADD COLUMN bone_kg REAL;
ALTER TABLE health ADD COLUMN bmr_kcal INTEGER;
ALTER TABLE health ADD COLUMN bmi REAL;
ALTER TABLE health ADD COLUMN body_age INTEGER;
ALTER TABLE health ADD COLUMN heart_rate INTEGER;
