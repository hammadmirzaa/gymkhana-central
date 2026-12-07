CREATE VIEW dbo.vwdebit
AS
SELECT     Balance AS Debit, SR
FROM         dbo.CheckoutMain
WHERE     (SR IS NOT NULL) AND (Balance > 0)
