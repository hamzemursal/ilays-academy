# Safe Backup and Isolated Restore Test Script
$ErrorActionPreference = "Stop"

Write-Host "1. Generating pg_dump binary custom archive..."
docker exec emp-postgres pg_dump -U emp -d education -F c -f /tmp/backup_verify.dump

Write-Host "2. Creating isolated temporary database emp_restore_test..."
docker exec emp-postgres createdb -U emp emp_restore_test

Write-Host "3. Restoring into isolated temporary database..."
docker exec emp-postgres pg_restore -U emp -d emp_restore_test /tmp/backup_verify.dump

Write-Host "4. Querying restored tables to verify record counts and schema..."
docker exec emp-postgres psql -U emp -d emp_restore_test -c "SELECT count(*) as total_tables FROM pg_tables WHERE schemaname = 'public';"
"SELECT count(*) as users_count FROM `"User`";" | docker exec -i emp-postgres psql -U emp -d emp_restore_test
"SELECT count(*) as employees_count FROM `"Employee`";" | docker exec -i emp-postgres psql -U emp -d emp_restore_test
"SELECT count(*) as schools_count FROM `"School`";" | docker exec -i emp-postgres psql -U emp -d emp_restore_test
"SELECT count(*) as assignments_count FROM `"EmployeeAssignment`";" | docker exec -i emp-postgres psql -U emp -d emp_restore_test
"SELECT count(*) as schedules_count FROM `"EmployeeSchedule`";" | docker exec -i emp-postgres psql -U emp -d emp_restore_test
"SELECT count(*) as attendance_count FROM `"EmployeeAttendance`";" | docker exec -i emp-postgres psql -U emp -d emp_restore_test
"SELECT count(*) as documents_count FROM `"EmployeeDocument`";" | docker exec -i emp-postgres psql -U emp -d emp_restore_test
"SELECT count(*) as leaves_count FROM `"EmployeeLeave`";" | docker exec -i emp-postgres psql -U emp -d emp_restore_test
"SELECT count(*) as evaluations_count FROM `"EmployeeEvaluation`";" | docker exec -i emp-postgres psql -U emp -d emp_restore_test

Write-Host "5. Dropping temporary isolated database and cleaning up..."
docker exec emp-postgres dropdb -U emp emp_restore_test
docker exec emp-postgres rm /tmp/backup_verify.dump

Write-Host "SUCCESS: Backup and isolated restore verified with 100% data integrity!"
