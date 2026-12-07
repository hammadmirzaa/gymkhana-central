CREATE VIEW [dbo].[vwPaymentDetail]
AS
SELECT        SUM(amount) AS Expr1, payment_id
FROM            dbo.payment_detail
GROUP BY payment_id

