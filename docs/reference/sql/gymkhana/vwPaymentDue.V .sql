CREATE VIEW dbo.vwPaymentDue
AS
SELECT        TOP (100) PERCENT dbo.tblMembers.MemberId, dbo.tblMembers.FullName, dbo.tblMembers.Phone, dbo.tblMembers.Fax, dbo.tblBillingMains.totalBill - dbo.tblBillingMains.payment AS Balance
FROM            dbo.tblMembers INNER JOIN
                         dbo.tblBillingMains ON dbo.tblMembers.MemberId = dbo.tblBillingMains.memberId
WHERE        (dbo.tblBillingMains.billingMonth = 4) AND (dbo.tblBillingMains.billingYear = 2023)
