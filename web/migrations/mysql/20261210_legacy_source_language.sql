-- One-time backfill of historical records with no source language.
UPDATE learning_record
SET source_language = 'en'
WHERE source_language IS NULL OR TRIM(source_language) = '';
