-- 003_view_bill_opening_mismatch.sql
-- The "Opening Balance Adjustment" screen reads the view dbo.vwBillOpeningMismatch, but that view does not exist in the
-- database (only dbo.vwopeningdiff, fixed to April 2026, does), so the screen always failed. This creates the view for every month:
-- bills whose Opening Balance differs from the sum of the openings of their lines.
-- ADDITIVE / SAFE: one new view, no table or data is touched. Runs once; safe to re-run.
IF OBJECT_ID('dbo.vwBillOpeningMismatch', 'V') IS NULL
EXEC('CREATE VIEW dbo.vwBillOpeningMismatch
AS
SELECT d.billingId, m.billingMonth, m.billingYear, m.memberId, mem.FullName, SUM(d.amount) AS damount, SUM(d.paid_amount) AS paid, SUM(d.opening_balance) AS openingdetail, MAX(m.openingBalance) AS openingmain
FROM dbo.tblBillingDetails AS d INNER JOIN dbo.tblBillingMains AS m ON d.billingId = m.id INNER JOIN dbo.tblMembers AS mem ON mem.MemberId = m.memberId
GROUP BY d.billingId, m.billingMonth, m.billingYear, m.memberId, mem.FullName
HAVING (MAX(m.openingBalance) - SUM(d.opening_balance) <> 0)');
GO
