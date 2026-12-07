CREATE VIEW [dbo].[vwbillcompare]
AS
SELECT        TOP (100) PERCENT dbo.vwBillDetail.billingId, dbo.tblBillingMains.payment, dbo.vwBillDetail.paid, dbo.tblBillingMains.memberId
FROM            dbo.vwBillDetail INNER JOIN
                         dbo.tblBillingMains ON dbo.vwBillDetail.billingId = dbo.tblBillingMains.id
WHERE        (dbo.tblBillingMains.billingMonth = 9) AND (dbo.tblBillingMains.billingYear = 2022) AND (dbo.tblBillingMains.payment - dbo.vwBillDetail.paid <> 0)

