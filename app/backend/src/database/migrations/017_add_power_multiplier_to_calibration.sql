-- Migration 017: Add power_multiplier to iot_calibration
-- Faktor koreksi linear untuk sensor PZEM power (Watt)
-- Formula: Actual Power = Raw Power × power_multiplier
-- Default: 1.0 (no correction)

ALTER TABLE iot_calibration
ADD COLUMN IF NOT EXISTS power_multiplier DECIMAL(5,3) DEFAULT 1.0;

COMMENT ON COLUMN iot_calibration.power_multiplier IS 'Faktor koreksi linear untuk sensor daya PZEM (default: 1.0)';

-- Update existing records to have default value 1.0
UPDATE iot_calibration SET power_multiplier = 1.0 WHERE power_multiplier IS NULL;

-- Add same column to history table if exists
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'iot_calibration_history') THEN
    ALTER TABLE iot_calibration_history ADD COLUMN IF NOT EXISTS power_multiplier DECIMAL(5,3) DEFAULT 1.0;
  END IF;
END $$;
