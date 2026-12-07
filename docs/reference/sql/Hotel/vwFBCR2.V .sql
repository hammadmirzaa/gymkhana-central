CREATE VIEW dbo.vwFBCR2
AS
SELECT     SUM(Amount) AS Paid
FROM         dbo.FBCR
WHERE     (ResId = 1) AND (BillId = '017038')
