-- Additive migration for Parent & Student Fees Dashboard (invoiceNumber, billingMonth, discountAmount, dueDate, paymentMethod, transactionRef)
ALTER TABLE "StudentFee"
  ADD COLUMN IF NOT EXISTS "invoiceNumber" TEXT,
  ADD COLUMN IF NOT EXISTS "billingMonth" TEXT,
  ADD COLUMN IF NOT EXISTS "discountAmount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "dueDate" TIMESTAMP(3);

ALTER TABLE "Payment"
  ADD COLUMN IF NOT EXISTS "paymentMethod" TEXT NOT NULL DEFAULT 'CASH',
  ADD COLUMN IF NOT EXISTS "transactionRef" TEXT;
