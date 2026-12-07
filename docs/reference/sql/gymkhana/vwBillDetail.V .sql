CREATE VIEW dbo.vwBillDetail
AS
SELECT        dbo.tblBillingDetails.billingId, SUM(dbo.tblBillingDetails.amount) AS damount, SUM(dbo.tblBillingDetails.paid_amount) AS paid, SUM(dbo.tblBillingDetails.opening_balance) AS opening
FROM            dbo.tblBillingDetails INNER JOIN
                         dbo.tblBillingMains ON dbo.tblBillingDetails.billingId = dbo.tblBillingMains.id
GROUP BY dbo.tblBillingDetails.billingId
