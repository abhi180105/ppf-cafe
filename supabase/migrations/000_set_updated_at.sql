-- Migration 000: set_updated_at Function
-- Created: 2026-10-26
-- Description: Creates the set_updated_at trigger function needed by earlier migrations

-- Generic updated_at trigger function
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;
