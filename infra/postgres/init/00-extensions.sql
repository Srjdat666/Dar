-- Runs once, on first container start. Migrations also declare these (IF NOT EXISTS) so
-- managed databases (RDS etc.) that don't run this file still get them.
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS citext;
