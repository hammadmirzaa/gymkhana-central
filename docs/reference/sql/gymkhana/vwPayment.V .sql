CREATE VIEW dbo.vwPayment
AS
SELECT DISTINCT TOP (100) PERCENT memberId
FROM            dbo.payments
WHERE        (payment_date BETWEEN '01/may/2022' AND '2/Nov/2022')
