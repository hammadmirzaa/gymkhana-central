CREATE VIEW dbo.vwPaymentDiff
AS
SELECT        dbo.tblBillingMains.id, dbo.tblBillingMains.memberId, dbo.tblBillingMains.payment, dbo.vwPaid.Expr1, dbo.tblBillingMains.payment - dbo.vwPaid.Expr1 AS Diff
FROM            dbo.tblBillingMains INNER JOIN
                         dbo.vwPaid ON dbo.tblBillingMains.id = dbo.vwPaid.billId
WHERE        (dbo.tblBillingMains.payment - dbo.vwPaid.Expr1 <> 0)
