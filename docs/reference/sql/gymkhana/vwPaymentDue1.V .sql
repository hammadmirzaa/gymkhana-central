CREATE VIEW dbo.vwPaymentDue1
AS
SELECT        MemberId, FullName, Phone, Balance
FROM            dbo.vwPaymentDue
WHERE        (NOT EXISTS
                             (SELECT        memberId
                               FROM            dbo.vwPayment
                               WHERE        (memberId = dbo.vwPaymentDue.MemberId)))
