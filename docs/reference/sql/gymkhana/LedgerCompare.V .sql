CREATE VIEW dbo.LedgerCompare
AS
SELECT        TOP (100) PERCENT dbo.tblBillingMains.id, dbo.vwLedger1.Dr - dbo.vwLedger1.Cr AS ledger, dbo.tblBillingMains.totalBill AS bill, dbo.vwLedger1.memberid
FROM            dbo.vwLedger1 INNER JOIN
                         dbo.tblBillingMains ON dbo.vwLedger1.memberid = dbo.tblBillingMains.memberId
WHERE        (dbo.tblBillingMains.billingMonth = 6) AND (dbo.tblBillingMains.billingYear = 2026) AND (dbo.tblBillingMains.isbill = 1) AND (dbo.vwLedger1.Dr - dbo.vwLedger1.Cr - dbo.tblBillingMains.totalBill <> 0)
