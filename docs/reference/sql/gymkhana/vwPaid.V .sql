CREATE VIEW dbo.vwPaid
AS
SELECT        SUM(payment_amount) AS Expr1, billId
FROM            dbo.payments
GROUP BY billId
