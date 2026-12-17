-- Allow independent Term 1 & Term 2 Examination Event invoices per enrollment in the same academic year.
-- Per-event duplicate protection is enforced by StudentFee_examFeeEventId_enrollmentId_key.
DROP INDEX IF EXISTS "student_fee_annual_exam_uniq";
