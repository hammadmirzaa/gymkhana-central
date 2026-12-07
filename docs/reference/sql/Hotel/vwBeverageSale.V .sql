CREATE VIEW dbo.vwBeverageSale
AS
SELECT     ISNULL(dbo.vwBeverage1.Amount, 0) AS Amount, dbo.BillMain.BillID, dbo.BillMain.ResID
FROM         dbo.BillMain LEFT OUTER JOIN
                      dbo.vwBeverage1 ON dbo.BillMain.ResID = dbo.vwBeverage1.ResID AND dbo.BillMain.BillID = dbo.vwBeverage1.BillID
