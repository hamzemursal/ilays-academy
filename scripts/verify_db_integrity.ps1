# Database Integrity and Constraint Verification
$ErrorActionPreference = "Stop"

Write-Host "Running PostgreSQL Integrity Audit..."

$sql = @'
DO $$
DECLARE
    r RECORD;
    cnt BIGINT;
BEGIN
    FOR r IN (
        SELECT
            tc.table_schema, 
            tc.table_name, 
            kcu.column_name, 
            ccu.table_schema AS foreign_table_schema,
            ccu.table_name AS foreign_table_name,
            ccu.column_name AS foreign_column_name 
        FROM 
            information_schema.table_constraints AS tc 
            JOIN information_schema.key_column_usage AS kcu
              ON tc.constraint_name = kcu.constraint_name
              AND tc.table_schema = kcu.table_schema
            JOIN information_schema.constraint_column_usage AS ccu
              ON ccu.constraint_name = tc.constraint_name
              AND ccu.table_schema = tc.table_schema
        WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public'
    ) LOOP
        EXECUTE format('SELECT count(*) FROM %I.%I t1 WHERE t1.%I IS NOT NULL AND NOT EXISTS (SELECT 1 FROM %I.%I t2 WHERE t2.%I = t1.%I)',
            r.table_schema, r.table_name, r.column_name,
            r.foreign_table_schema, r.foreign_table_name, r.foreign_column_name, r.column_name
        ) INTO cnt;
        IF cnt > 0 THEN
            RAISE EXCEPTION 'Foreign key violation: table %.% column % has % orphaned records referencing %.%',
                r.table_schema, r.table_name, r.column_name, cnt, r.foreign_table_schema, r.foreign_table_name;
        END IF;
    END LOOP;
    RAISE NOTICE 'Integrity Check Passed: All foreign key constraints are 100%% valid with zero orphaned records.';
END;
$$ LANGUAGE plpgsql;
'@

$sql | docker exec -i emp-postgres psql -U emp -d education
Write-Host "Integrity audit completed successfully!"
